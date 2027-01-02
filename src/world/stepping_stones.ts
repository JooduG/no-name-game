import { hash_pixel, is_water_tile } from "./biome_field.ts";
import { BIOMES, type ColorTriple } from "./biomes.ts";
import { get_water_flow, TILE, type GameMap } from "./maps.ts";
import type { GroundSurface } from "./tile_maker.ts";
import { WATER_ANIM_FPS } from "./water_overlay.ts";
import { TILE_SIZE } from "./world.ts";

interface StoneLayer {
  canvas: HTMLCanvasElement;
  ox: number;
  oy: number;
  north_rim: Array<[number, number, number]>;
}

interface PlacedStone {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  seed: number;
}

interface StoneSpec extends PlacedStone {
  wall_base: number;
}

interface StoneFullSpec extends StoneSpec {
  x0: number;
  tone: number;
  warm: number;
  allow_moss: boolean;
}

interface StoneBounds {
  x0: number;
  y0: number;
  y1_top: number;
  lw: number;
  lh: number;
}

interface StoneRaster {
  top_mask: Uint8Array;
  wall_h: Uint8Array;
  top_count: number;
}

interface StoneBuildContext {
  map: GameMap;
  surface: GroundSurface;
  ox: number;
  oy: number;
  bw: number;
  bh: number;
  open_mask: Uint8Array;
  occupied_mask: Uint8Array;
  solid_mask: Uint8Array;
  img_data: Uint8ClampedArray;
  north_rim: Array<[number, number, number]>;
  placed_stones: PlacedStone[];
}

const STONE_FOAM_FILL = "rgba(255, 255, 255, 0.30)";
const STONE_GAP_PX = 1;
const STONE_TERRITORY_BLEED_PX = 10;

const stone_layer_cache = new WeakMap<GroundSurface, StoneLayer | null>();

function clamp_byte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

function point_in_poly(px: number, py: number, verts: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = verts.length - 1; i < verts.length; j = i, i += 1) {
    const xi = verts[i][0];
    const yi = verts[i][1];
    const xj = verts[j][0];
    const yj = verts[j][1];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function put_rgba(data: Uint8ClampedArray, idx: number, r: number, g: number, b: number, a: number): void {
  const off = idx * 4;
  data[off] = r;
  data[off + 1] = g;
  data[off + 2] = b;
  data[off + 3] = a;
}

function put_tinted_rgb(data: Uint8ClampedArray, idx: number, rgb: ColorTriple, tone: number, warm: number): void {
  put_rgba(data, idx, clamp_byte(rgb[0] + tone + warm), clamp_byte(rgb[1] + tone), clamp_byte(rgb[2] + tone - warm), 255);
}

function is_shallow_water_px(surface: GroundSurface, x: number, y: number): boolean {
  const cx = Math.min(Math.max(x, 0), surface.width - 1);
  const cy = Math.min(Math.max(y, 0), surface.height - 1);
  const idx = cy * surface.width + cx;
  return surface.water_mask[idx] === 1 && surface.biome_buf[idx] !== BIOMES.water_deep.id;
}

function is_stone_tile_at(map: GameMap, wx: number, wy: number, tile_h: number): boolean {
  const c = Math.floor(wx / TILE_SIZE);
  const r = Math.floor(wy / tile_h);
  if (c < 0 || c >= map.cols || r < 0 || r >= map.rows) return false;
  return map.grid[r][c] === TILE.STEPPING_STONE;
}

function is_in_stone_territory(map: GameMap, wx: number, wy: number, tile_h: number): boolean {
  if (is_stone_tile_at(map, wx, wy, tile_h)) return true;
  const m = STONE_TERRITORY_BLEED_PX;
  return (
    is_stone_tile_at(map, wx - m, wy, tile_h) ||
    is_stone_tile_at(map, wx + m, wy, tile_h) ||
    is_stone_tile_at(map, wx, wy - m, tile_h) ||
    is_stone_tile_at(map, wx, wy + m, tile_h)
  );
}

function build_stone_open_mask(map: GameMap, surface: GroundSurface, ox: number, oy: number, bw: number, bh: number): Uint8Array {
  const open_mask = new Uint8Array(bw * bh);
  const tile_h = surface.tile_h;

  for (let ly = 0; ly < bh; ly += 1) {
    const wy = oy + ly;
    const row_off = ly * bw;
    for (let lx = 0; lx < bw; lx += 1) {
      const wx = ox + lx;
      if (!is_in_stone_territory(map, wx, wy, tile_h)) continue;
      if (!is_shallow_water_px(surface, wx, wy)) continue;

      let blocked = false;
      for (let d = 1; d <= 5 && !blocked; d += 1) {
        if (!is_shallow_water_px(surface, wx, wy - d)) blocked = true;
        else if (!is_shallow_water_px(surface, wx - d, wy)) blocked = true;
        else if (!is_shallow_water_px(surface, wx + d, wy)) blocked = true;
        else if (d <= 4 && !is_shallow_water_px(surface, wx, wy + d)) blocked = true;
        else if (d <= 4) {
          if (
            !is_shallow_water_px(surface, wx - d, wy - d) ||
            !is_shallow_water_px(surface, wx + d, wy - d) ||
            !is_shallow_water_px(surface, wx - d, wy + d) ||
            !is_shallow_water_px(surface, wx + d, wy + d)
          ) {
            blocked = true;
          }
        }
      }
      if (!blocked) open_mask[row_off + lx] = 1;
    }
  }
  return open_mask;
}

function make_stone_verts(cx: number, cy: number, rx: number, ry: number, seed: number): Array<[number, number]> {
  const n_verts = 5 + Math.floor(hash_pixel(seed, 1, 701) * 3);
  const tilt = (hash_pixel(seed, 2, 709) - 0.5) * 0.72;
  const cos_t = Math.cos(tilt);
  const sin_t = Math.sin(tilt);
  const base_angle = hash_pixel(seed, 3, 719) * Math.PI * 2;
  const verts: Array<[number, number]> = [];

  for (let i = 0; i < n_verts; i += 1) {
    const jitter_a = (hash_pixel(seed, 10 + i, 727) - 0.5) * (Math.PI / n_verts) * 0.78;
    const ang = base_angle + (i / n_verts) * Math.PI * 2 + jitter_a;
    const r_scale = 0.76 + hash_pixel(seed, 30 + i, 733) * 0.34;
    const lx = Math.cos(ang) * rx * r_scale;
    const ly = Math.sin(ang) * ry * r_scale;
    verts.push([cx + lx * cos_t - ly * sin_t, cy + lx * sin_t + ly * cos_t]);
  }
  return verts;
}

function build_local_crack(top_mask: Uint8Array, dims: { lw: number; lh: number; x0: number; y0: number }, spec: StoneSpec): Uint8Array {
  const { lw, lh, x0, y0 } = dims;
  const crack_mask = new Uint8Array(lw * lh);
  if (spec.rx < 11) return crack_mask;

  let fx = Math.round(spec.cx - x0 + (hash_pixel(spec.seed, 41, 739) - 0.5) * spec.rx * 0.75);
  let fy = Math.round(spec.cy - y0 + (hash_pixel(spec.seed, 42, 743) - 0.5) * spec.ry * 0.65);
  const dir_x = hash_pixel(spec.seed, 43, 751) < 0.5 ? 1 : -1;
  const steps = 6 + Math.floor(hash_pixel(spec.seed, 44, 757) * 8);

  for (let s = 0; s < steps; s += 1) {
    if (fx > 1 && fx < lw - 2 && fy > 1 && fy < lh - 2) {
      const idx = fy * lw + fx;
      if (top_mask[idx] === 1 && top_mask[idx + lw] === 1 && top_mask[idx - lw] === 1) {
        crack_mask[idx] = 1;
      }
    }
    fx += dir_x;
    const step_h = hash_pixel(spec.seed + s * 13, 45, 761);
    if (step_h < 0.28) fy += 1;
    else if (step_h > 0.76) fy -= 1;
  }
  return crack_mask;
}

function find_dist_up(top_mask: Uint8Array, lw: number, lx: number, ly: number, max_d: number): number {
  for (let d = 1; d <= max_d; d += 1) {
    if (ly - d >= 0 && top_mask[(ly - d) * lw + lx] === 1) return d;
  }
  return 0;
}

function mark_stone_clearance(occupied_mask: Uint8Array, bw: number, bh: number, gx: number, gy: number): void {
  for (let dy = -STONE_GAP_PX; dy <= STONE_GAP_PX; dy += 1) {
    const ny = gy + dy;
    if (ny < 0 || ny >= bh) continue;
    const row_off = ny * bw;
    for (let dx = -STONE_GAP_PX; dx <= STONE_GAP_PX; dx += 1) {
      const nx = gx + dx;
      if (nx >= 0 && nx < bw) occupied_mask[row_off + nx] = 1;
    }
  }
}

function shade_layer_stone_top(
  data: Uint8ClampedArray,
  gidx: number,
  local: { lx: number; ly: number; lw: number; lh: number; top_mask: Uint8Array; crack_mask: Uint8Array; lidx: number },
  spec: StoneFullSpec,
): void {
  const { lx, ly, lw, lh, top_mask, crack_mask, lidx } = local;
  const { tone, warm, cx, rx, x0, seed } = spec;
  const is_n = ly === 0 || top_mask[lidx - lw] === 0;
  const is_s = ly === lh - 1 || top_mask[lidx + lw] === 0;
  const is_w = lx === 0 || top_mask[lidx - 1] === 0;
  const is_e = lx === lw - 1 || top_mask[lidx + 1] === 0;

  if (is_s) {
    if (x0 + lx > cx + rx * 0.25) put_tinted_rgb(data, gidx, [136, 143, 152], tone, warm);
    else put_tinted_rgb(data, gidx, [166, 173, 181], tone, warm);
    return;
  }
  if (is_n || is_w) {
    put_tinted_rgb(data, gidx, [150, 157, 166], tone, warm);
    return;
  }
  if (is_e) {
    put_tinted_rgb(data, gidx, [108, 116, 126], tone, warm);
    return;
  }
  if (crack_mask[lidx] === 1) {
    put_tinted_rgb(data, gidx, [96, 103, 113], tone, warm);
    return;
  }
  if (ly > 0 && crack_mask[lidx - lw] === 1) {
    put_tinted_rgb(data, gidx, [148, 155, 164], tone, warm);
    return;
  }

  const gx = Math.floor((lx + (ly & 1) * 2) / 3);
  const gy = Math.floor(ly / 2);
  const g_hash = hash_pixel(seed + gx * 7, gy * 11, 769);
  if (g_hash < 0.24) put_tinted_rgb(data, gidx, [119, 126, 135], tone, warm);
  else if (g_hash > 0.84) put_tinted_rgb(data, gidx, [142, 149, 158], tone, warm);
  else put_tinted_rgb(data, gidx, [130, 137, 146], tone, warm);
}

function shade_layer_stone_wall(data: Uint8ClampedArray, gidx: number, dist_up: number, wh: number, spec: StoneFullSpec, gx: number): void {
  const { tone, warm, cx, rx, seed, allow_moss } = spec;
  const is_crevice = hash_pixel(seed + gx * 5, 61, 773) < 0.16;
  const is_right = gx > cx + rx * 0.2;
  const has_moss = allow_moss && wh >= 4 && dist_up >= wh - 2 && dist_up <= wh - 1 && gx > cx && hash_pixel(seed + (gx >> 1) * 3, 62, 787) < 0.36;

  if (dist_up === wh) put_tinted_rgb(data, gidx, [38, 48, 56], Math.round(tone * 0.5), 0);
  else if (has_moss) put_rgba(data, gidx, 60, 96, 56, 255);
  else if (dist_up === wh - 1) {
    if (is_right || is_crevice) put_tinted_rgb(data, gidx, [48, 57, 66], tone, warm);
    else put_tinted_rgb(data, gidx, [60, 70, 80], tone, warm);
  } else if (is_right || is_crevice) {
    put_tinted_rgb(data, gidx, [68, 76, 86], tone, warm);
  } else {
    put_tinted_rgb(data, gidx, [86, 95, 105], tone, warm);
  }
}

function rasterize_stone_top(verts: Array<[number, number]>, bounds: StoneBounds, spec: StoneSpec): StoneRaster {
  const { x0, y0, y1_top, lw, lh } = bounds;
  const top_mask = new Uint8Array(lw * lh);
  const wall_h = new Uint8Array(lw);
  const wall_phase = hash_pixel(spec.seed, 51, 797) * Math.PI * 2;
  let top_count = 0;

  for (let lx = 0; lx < lw; lx += 1) {
    const jitter_w = spec.wall_base >= 4 ? Math.round(Math.sin(lx * 0.22 + wall_phase) * 0.85) : 0;
    wall_h[lx] = Math.max(2, spec.wall_base + jitter_w);
  }

  for (let ly = 0; ly <= y1_top - y0; ly += 1) {
    const gy = y0 + ly;
    const row_off = ly * lw;
    for (let lx = 0; lx < lw; lx += 1) {
      if (point_in_poly(x0 + lx + 0.5, gy + 0.5, verts)) {
        top_mask[row_off + lx] = 1;
        top_count += 1;
      }
    }
  }
  return { top_mask, wall_h, top_count };
}

function is_stone_footprint_clear(ctx: StoneBuildContext, bounds: StoneBounds, top_mask: Uint8Array, wall_h: Uint8Array): boolean {
  const { bw, open_mask, occupied_mask } = ctx;
  const { x0, y0, lw, lh } = bounds;
  for (let ly = 0; ly < lh; ly += 1) {
    const g_row = (y0 + ly) * bw;
    const l_row = ly * lw;
    for (let lx = 0; lx < lw; lx += 1) {
      const wh = wall_h[lx];
      const is_top = top_mask[l_row + lx] === 1;
      const dist_up = is_top ? 0 : find_dist_up(top_mask, lw, lx, ly, wh);
      if (!is_top && dist_up === 0) continue;

      const gidx = g_row + x0 + lx;
      if (open_mask[gidx] !== 1 || occupied_mask[gidx] !== 0) return false;
    }
  }
  return true;
}

function commit_stone_pixels(ctx: StoneBuildContext, bounds: StoneBounds, raster: StoneRaster, spec: StoneSpec): void {
  const { map, surface, ox, oy, bw, bh, open_mask, occupied_mask, solid_mask, img_data, north_rim } = ctx;
  const { x0, y0, lw, lh } = bounds;
  const { top_mask, wall_h } = raster;
  const crack_mask = build_local_crack(top_mask, { lw, lh, x0, y0 }, spec);
  const full_spec: StoneFullSpec = {
    ...spec,
    x0,
    tone: Math.round((hash_pixel(spec.seed, 71, 809) - 0.5) * 24),
    warm: Math.round((hash_pixel(spec.seed, 72, 811) - 0.5) * 8),
    allow_moss: hash_pixel(spec.seed, 73, 821) < 0.34,
  };
  const foam_phase = Math.floor(hash_pixel(spec.seed, 74, 823) * 9);
  const tile_h = surface.tile_h;

  for (let ly = 0; ly < lh; ly += 1) {
    const gy = y0 + ly;
    const g_row = gy * bw;
    const l_row = ly * lw;
    for (let lx = 0; lx < lw; lx += 1) {
      const gx = x0 + lx;
      const gidx = g_row + gx;
      const lidx = l_row + lx;
      const wh = wall_h[lx];

      if (top_mask[lidx] === 1) {
        shade_layer_stone_top(img_data, gidx, { lx, ly, lw, lh, top_mask, crack_mask, lidx }, full_spec);
        solid_mask[gidx] = 1;
        mark_stone_clearance(occupied_mask, bw, bh, gx, gy);

        if (spec.rx >= 9 && (ly === 0 || top_mask[lidx - lw] === 0)) {
          const wx = ox + gx;
          const wy = oy + gy;
          const flow = get_water_flow(map, Math.floor(wx / TILE_SIZE), Math.floor(wy / tile_h));
          if (flow.flowY > 0 && wy > 0) north_rim.push([wx, wy - 1, foam_phase]);
        }
        continue;
      }

      const dist_up = find_dist_up(top_mask, lw, lx, ly, wh + 2);
      if (dist_up > 0 && dist_up <= wh) {
        shade_layer_stone_wall(img_data, gidx, dist_up, wh, full_spec, gx);
        solid_mask[gidx] = 1;
        mark_stone_clearance(occupied_mask, bw, bh, gx, gy);
      } else if (dist_up > wh) {
        if (solid_mask[gidx] === 0 && open_mask[gidx] === 1 && img_data[gidx * 4 + 3] === 0) {
          put_rgba(img_data, gidx, 0, 0, 0, 72);
        }
      } else if (solid_mask[gidx] === 0 && open_mask[gidx] === 1 && img_data[gidx * 4 + 3] === 0) {
        const touches_top = (ly + 1 < lh && top_mask[lidx + lw] === 1) || (lx > 0 && top_mask[lidx - 1] === 1) || (lx + 1 < lw && top_mask[lidx + 1] === 1);
        if (touches_top) put_rgba(img_data, gidx, 0, 0, 0, 44);
      }
    }
  }
}

function try_place_stone(ctx: StoneBuildContext, spec: StoneSpec): boolean {
  const { bw, bh, placed_stones } = ctx;
  const verts = make_stone_verts(spec.cx, spec.cy, spec.rx, spec.ry, spec.seed);

  let min_vx = Infinity;
  let max_vx = -Infinity;
  let min_vy = Infinity;
  let max_vy = -Infinity;
  for (const [vx, vy] of verts) {
    if (vx < min_vx) min_vx = vx;
    if (vx > max_vx) max_vx = vx;
    if (vy < min_vy) min_vy = vy;
    if (vy > max_vy) max_vy = vy;
  }

  const x0 = Math.floor(min_vx) - 1;
  const x1 = Math.ceil(max_vx) + 1;
  const y0 = Math.floor(min_vy) - 1;
  const y1_top = Math.ceil(max_vy);
  const y1_full = y1_top + spec.wall_base + 3;
  if (x0 < 1 || x1 >= bw - 1 || y0 < 1 || y1_full >= bh - 1) return false;

  const bounds: StoneBounds = { x0, y0, y1_top, lw: x1 - x0 + 1, lh: y1_full - y0 + 1 };
  const raster = rasterize_stone_top(verts, bounds, spec);
  if (raster.top_count < 18) return false;
  if (!is_stone_footprint_clear(ctx, bounds, raster.top_mask, raster.wall_h)) return false;

  commit_stone_pixels(ctx, bounds, raster, spec);
  placed_stones.push({ cx: spec.cx, cy: spec.cy, rx: spec.rx, ry: spec.ry, seed: spec.seed });
  return true;
}

function populate_anchor_stones(ctx: StoneBuildContext, cells: Array<{ c: number; r: number }>, tile_h: number): void {
  const { map, ox, oy } = ctx;

  for (const { c, r } of cells) {
    const west_shore = c > 0 && !is_water_tile(map, c - 1, r);
    const east_shore = c < map.cols - 1 && !is_water_tile(map, c + 1, r);
    const north_shore = r > 0 && !is_water_tile(map, c, r - 1);
    const south_shore = r < map.rows - 1 && !is_water_tile(map, c, r + 1);
    const is_shore = west_shore || east_shore || north_shore || south_shore;

    const base_x = c * TILE_SIZE + TILE_SIZE / 2 - ox;
    const base_y = r * tile_h + tile_h / 2 - oy;
    const bias_x = west_shore && !east_shore ? -6 : east_shore && !west_shore ? 6 : 0;
    const bias_y = south_shore && !north_shore ? 4 : north_shore && !south_shore ? 2 : 0;

    // Non-shore tiles split between single hero slabs (~65%) and tight medium pairs (~35%)
    const use_pair = !is_shore && hash_pixel(c, r, 827) < 0.35;
    let placed_count = 0;

    if (use_pair) {
      const tilt_sign = hash_pixel(c, r, 828) < 0.5 ? 1 : -1;
      for (const side of [-1, 1]) {
        for (let attempt = 0; attempt < 5; attempt += 1) {
          const seed = c * 151 + r * 941 + (side + 2) * 71 + attempt * 29;
          const rx = Math.max(9.5, 13.5 + hash_pixel(seed, 1, 829) * 3 - attempt * 0.7);
          const ry = Math.max(5.5, 7 + hash_pixel(seed, 2, 839) * 2 - attempt * 0.35);
          const jx = side * (13 - attempt) + (hash_pixel(seed, 3, 853) - 0.5) * 6;
          const jy = side * tilt_sign * 4 + (hash_pixel(seed, 4, 857) - 0.5) * 6;
          if (try_place_stone(ctx, { cx: base_x + jx, cy: base_y + jy, rx, ry, wall_base: 4, seed })) {
            placed_count += 1;
            break;
          }
        }
      }
      if (placed_count > 0) continue;
    }

    // Guaranteed primary anchor (always lands on shore-entry tiles & single-slab tiles)
    const is_big = is_shore || hash_pixel(c, r, 827) > 0.52;
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const seed = c * 131 + r * 977 + attempt * 37;
      const shrink = attempt * 0.9;
      const rx = Math.max(11, (is_big ? 19.5 + hash_pixel(seed, 1, 829) * 5.5 : 15 + hash_pixel(seed, 1, 829) * 4.5) - shrink);
      const ry = Math.max(6.5, (is_big ? 9.5 + hash_pixel(seed, 2, 839) * 3.2 : 7.5 + hash_pixel(seed, 2, 839) * 2.5) - shrink * 0.45);
      const jitter_scale = attempt < 6 ? 1 : 0.35;
      const jx = bias_x + (hash_pixel(seed, 3, 853) - 0.5) * (is_shore ? 8 : 16) * jitter_scale;
      const jy = bias_y + (hash_pixel(seed, 4, 857) - 0.5) * (is_shore ? 6 : 12) * jitter_scale;
      if (try_place_stone(ctx, { cx: base_x + jx, cy: base_y + jy, rx, ry, wall_base: rx >= 16 ? 5 : 4, seed })) {
        break;
      }
    }
  }
}

function populate_seam_bridgers(ctx: StoneBuildContext, cells: Array<{ c: number; r: number }>, cell_set: Set<string>, tile_h: number): void {
  const { ox, oy } = ctx;
  for (const { c, r } of cells) {
    // Horizontal seam bridge (c, r) <-> (c + 1, r)
    if (cell_set.has(`${c + 1},${r}`)) {
      const sx = (c + 1) * TILE_SIZE - ox;
      const sy = r * tile_h + tile_h / 2 - oy;
      for (let attempt = 0; attempt < 6; attempt += 1) {
        const seed = c * 211 + r * 613 + attempt * 41 + 10000;
        const rx = Math.max(8.5, 11.5 + hash_pixel(seed, 1, 859) * 4.8 - attempt * 0.65);
        const ry = Math.max(5, 6 + hash_pixel(seed, 2, 863) * 2.8 - attempt * 0.25);
        const jx = (hash_pixel(seed, 3, 877) - 0.5) * 14;
        const jy = (hash_pixel(seed, 4, 881) - 0.5) * 20;
        if (try_place_stone(ctx, { cx: sx + jx, cy: sy + jy, rx, ry, wall_base: rx >= 12.5 ? 4 : 3, seed })) break;
      }
    }

    // Vertical seam bridge (c, r) <-> (c, r + 1)
    if (cell_set.has(`${c},${r + 1}`)) {
      const sx = c * TILE_SIZE + TILE_SIZE / 2 - ox;
      const sy = (r + 1) * tile_h - oy;
      for (let attempt = 0; attempt < 6; attempt += 1) {
        const seed = c * 257 + r * 701 + attempt * 43 + 20000;
        const rx = Math.max(8.5, 11 + hash_pixel(seed, 1, 883) * 5 - attempt * 0.6);
        const ry = Math.max(5, 6 + hash_pixel(seed, 2, 887) * 2.5 - attempt * 0.25);
        const jx = (hash_pixel(seed, 3, 907) - 0.5) * 24;
        const jy = (hash_pixel(seed, 4, 911) - 0.5) * 12;
        if (try_place_stone(ctx, { cx: sx + jx, cy: sy + jy, rx, ry, wall_base: rx >= 12 ? 4 : 3, seed })) break;
      }
    }

    // Diagonal stepping connectors
    for (const dc of [-1, 1]) {
      if (!cell_set.has(`${c + dc},${r + 1}`)) continue;
      const sx = (c + (dc > 0 ? 1 : 0)) * TILE_SIZE - ox;
      const sy = (r + 1) * tile_h - oy;
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const seed = c * 317 + r * 809 + (dc + 2) * 53 + attempt * 19 + 30000;
        const rx = 8.5 + hash_pixel(seed, 1, 919) * 3.5;
        const ry = 5 + hash_pixel(seed, 2, 929) * 2.2;
        const jx = (hash_pixel(seed, 3, 937) - 0.5) * 12;
        const jy = (hash_pixel(seed, 4, 941) - 0.5) * 10;
        if (try_place_stone(ctx, { cx: sx + jx, cy: sy + jy, rx, ry, wall_base: 3, seed })) break;
      }
    }
  }
}

const COMPANION_STONE_PASSES = [
  {
    attempts: 14,
    max_added: 3,
    seed_mul: 7,
    seed_step: 97,
    seed_add: 50000,
    salts: [947, 953, 967, 971, 977],
    rx_min: 6.2,
    rx_span: 4.2,
    ry_min: 3.8,
    ry_span: 2.2,
    dx_span: 2.2,
    dy_span: 1.6,
    tall_rx: 8.5,
  },
  {
    attempts: 8,
    max_added: 2,
    seed_mul: 11,
    seed_step: 113,
    seed_add: 70000,
    salts: [983, 991, 997, 1009, 1013],
    rx_min: 4.6,
    rx_span: 2.6,
    ry_min: 2.9,
    ry_span: 1.5,
    dx_span: 1.5,
    dy_span: 1.2,
    tall_rx: Infinity,
  },
] as const;

function populate_companion_stones(ctx: StoneBuildContext): void {
  for (const pass of COMPANION_STONE_PASSES) {
    const parents = ctx.placed_stones.slice();
    for (const parent of parents) {
      let added = 0;
      for (let i = 0; i < pass.attempts && added < pass.max_added; i += 1) {
        const seed = parent.seed * pass.seed_mul + i * pass.seed_step + pass.seed_add;
        const ang = hash_pixel(seed, 1, pass.salts[0]) * Math.PI * 2;
        const rx = pass.rx_min + hash_pixel(seed, 2, pass.salts[1]) * pass.rx_span;
        const ry = pass.ry_min + hash_pixel(seed, 3, pass.salts[2]) * pass.ry_span;
        const dist_x = parent.rx + rx + 0.5 + hash_pixel(seed, 4, pass.salts[3]) * pass.dx_span;
        const dist_y = parent.ry + ry + 0.5 + hash_pixel(seed, 5, pass.salts[4]) * pass.dy_span;
        const cx = parent.cx + Math.cos(ang) * dist_x;
        const cy = parent.cy + Math.sin(ang) * dist_y;
        const wall_base = rx >= pass.tall_rx ? 3 : 2;
        if (try_place_stone(ctx, { cx, cy, rx, ry, wall_base, seed })) {
          added += 1;
        }
      }
    }
  }
}

function get_stepping_stone_layer(map: GameMap, surface: GroundSurface): StoneLayer | null {
  if (stone_layer_cache.has(surface)) return stone_layer_cache.get(surface) ?? null;

  const cells: Array<{ c: number; r: number }> = [];
  const cell_set = new Set<string>();
  let min_c = map.cols;
  let max_c = -1;
  let min_r = map.rows;
  let max_r = -1;

  for (let r = 0; r < map.rows; r += 1) {
    for (let c = 0; c < map.cols; c += 1) {
      if (map.grid[r][c] !== TILE.STEPPING_STONE) continue;
      cells.push({ c, r });
      cell_set.add(`${c},${r}`);
      if (c < min_c) min_c = c;
      if (c > max_c) max_c = c;
      if (r < min_r) min_r = r;
      if (r > max_r) max_r = r;
    }
  }

  if (cells.length === 0) {
    stone_layer_cache.set(surface, null);
    return null;
  }

  const tile_h = surface.tile_h;
  const pad = 16;
  const ox = Math.max(0, min_c * TILE_SIZE - pad);
  const oy = Math.max(0, min_r * tile_h - pad);
  const max_x = Math.min(surface.width, (max_c + 1) * TILE_SIZE + pad);
  const max_y = Math.min(surface.height, (max_r + 1) * tile_h + pad);
  const bw = max_x - ox;
  const bh = max_y - oy;

  const canvas = document.createElement("canvas");
  canvas.width = bw;
  canvas.height = bh;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Failed to acquire 2D canvas context for stepping stones");
  const img = context.createImageData(bw, bh);

  const ctx: StoneBuildContext = {
    map,
    surface,
    ox,
    oy,
    bw,
    bh,
    open_mask: build_stone_open_mask(map, surface, ox, oy, bw, bh),
    occupied_mask: new Uint8Array(bw * bh),
    solid_mask: new Uint8Array(bw * bh),
    img_data: img.data,
    north_rim: [],
    placed_stones: [],
  };

  populate_anchor_stones(ctx, cells, tile_h);
  populate_seam_bridgers(ctx, cells, cell_set, tile_h);
  populate_companion_stones(ctx);

  context.putImageData(img, 0, 0);
  const layer: StoneLayer = { canvas, ox, oy, north_rim: ctx.north_rim };
  stone_layer_cache.set(surface, layer);
  return layer;
}

export function draw_stepping_stone_layer(context: CanvasRenderingContext2D, map: GameMap, surface: GroundSurface, world_time: number): void {
  const layer = get_stepping_stone_layer(map, surface);
  if (!layer) return;

  context.drawImage(layer.canvas, layer.ox, layer.oy);

  const tick = Math.floor(world_time * WATER_ANIM_FPS);
  context.fillStyle = STONE_FOAM_FILL;
  for (const [wx, wy, phase] of layer.north_rim) {
    if ((wx + tick + phase) % 9 <= 1) {
      context.fillRect(wx, wy, 1, 1);
    }
  }
}
