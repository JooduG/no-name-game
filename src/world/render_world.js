import { hash_pixel, is_water_tile } from "./biome_field.js";
import { BIOME_LIST, BIOMES } from "./biomes.js";
import { get_water_flow, TILE } from "./maps.js";
import { get_ground_surface } from "./tile_maker.js";
import { draw_water_overlay, WATER_ANIM_FPS } from "./water_overlay.js";
import { PROJECTION_Y, TILE_SIZE } from "./world.js";

// Set to 0 if you prefer completely static grass tufts.
const GRASS_SWAY_FPS = 2;

// Color-by-numbers sweeping grass tuft silhouettes:
// '.' = empty, 'd' = deep root/core, '1' = blade underside,
// '2' = lit blade body, '3' = sunlit tip, 's' = grounded contact shadow.
const GRASS_TUFT_VARIANTS = [
  [
    "......3......",
    ".3...32......",
    ".2...21....3.",
    "..2..21...32.",
    "..21.21..21..",
    "..21.11.21...",
    "...21d111....",
    "...1dd1d.....",
    "....ddd......",
    ".....dd......",
    "....sdds.....",
    "....ssss.....",
  ],
  [".....3.....", ".3..32...3.", ".2..21..32.", "..2121.21..", "..11d111...", "...1dd1....", "....ddd....", "...sddds...", "....sss...."],
  [
    "....3...3....",
    "....2..32....",
    ".3..21.21..3.",
    ".21.21.21.32.",
    "..2111.1121..",
    "..11d11d11...",
    "...1dddd1....",
    "....dddd.....",
    "...sdddds....",
    "....ssss.....",
  ],
];

const TUFT_SHADOW_FILL = "rgba(0, 0, 0, 0.30)";
const STONE_FOAM_FILL = "rgba(255, 255, 255, 0.30)";
const STONE_GAP_PX = 1;
const STONE_TERRITORY_BLEED_PX = 10;

const shade_cache = new Map();
const stone_layer_cache = new WeakMap();

function clamp_byte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

function shade_hex(hex, factor, lift = 0) {
  const key = `${hex}_${factor}_${lift}`;
  const cached = shade_cache.get(key);
  if (cached) return cached;

  const value = Number.parseInt(hex.slice(1), 16);
  const r = clamp_byte(Math.round(((value >> 16) & 255) * factor + lift));
  const g = clamp_byte(Math.round(((value >> 8) & 255) * factor + lift));
  const b = clamp_byte(Math.round((value & 255) * factor + lift));
  const result = `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
  shade_cache.set(key, result);
  return result;
}

function sample_surface_biome(surface, wx, wy) {
  const sx = Math.min(Math.max(Math.round(wx), 0), surface.width - 1);
  const sy = Math.min(Math.max(Math.round(wy), 0), surface.height - 1);
  return BIOME_LIST[surface.biome_buf[sy * surface.width + sx]];
}

function can_host_foliage(biome) {
  if (!biome) return false;
  if (typeof biome.supports_foliage === "boolean") return biome.supports_foliage;
  return !biome.isLiquid && biome.border_style !== "crisp";
}

function draw_grass_tuft(context, tuft) {
  const { bx, by, biome, seed, world_time } = tuft;
  const variant_idx = Math.floor(hash_pixel(seed, 1, 311) * GRASS_TUFT_VARIANTS.length);
  const sprite = GRASS_TUFT_VARIANTS[variant_idx];
  const flip_x = hash_pixel(seed, 2, 313) < 0.5;
  const rows = sprite.length;
  const cols = sprite[0].length;

  const base_x = Math.round(bx) - Math.floor(cols / 2);
  const base_y = Math.round(by) - (rows - 2);

  let tip_dx = 0;
  if (GRASS_SWAY_FPS > 0) {
    const tick = Math.floor(world_time * GRASS_SWAY_FPS);
    const phase = (tick + Math.floor(bx / 56) + Math.floor(by / 64)) & 3;
    tip_dx = phase === 1 || phase === 2 ? 1 : 0;
  }
  const sway_cutoff_row = Math.floor(rows * 0.45);

  const colors = {
    s: TUFT_SHADOW_FILL,
    d: shade_hex(biome.palette[0], 0.68),
    1: biome.palette[0],
    2: biome.palette[3],
    3: shade_hex(biome.palette[3], 1.14, 8),
  };

  for (let sy = 0; sy < rows; sy += 1) {
    const row = sprite[sy];
    const row_dx = sy < sway_cutoff_row ? tip_dx : 0;
    const py = base_y + sy;

    for (let sx = 0; sx < cols; sx += 1) {
      const ch = row[flip_x ? cols - 1 - sx : sx];
      const fill = colors[ch];
      if (!fill) continue;
      context.fillStyle = fill;
      context.fillRect(base_x + sx + row_dx, py, 1, 1);
    }
  }
}

function point_in_poly(px, py, verts) {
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

function put_rgba(data, idx, r, g, b, a) {
  const off = idx * 4;
  data[off] = r;
  data[off + 1] = g;
  data[off + 2] = b;
  data[off + 3] = a;
}

function put_tinted_rgb(data, idx, rgb, tone, warm) {
  put_rgba(data, idx, clamp_byte(rgb[0] + tone + warm), clamp_byte(rgb[1] + tone), clamp_byte(rgb[2] + tone - warm), 255);
}

function is_shallow_water_px(surface, x, y) {
  const cx = Math.min(Math.max(x, 0), surface.width - 1);
  const cy = Math.min(Math.max(y, 0), surface.height - 1);
  const idx = cy * surface.width + cx;
  return surface.water_mask[idx] === 1 && surface.biome_buf[idx] !== BIOMES.water_deep.id;
}

function is_stone_tile_at(map, wx, wy, tile_h) {
  const c = Math.floor(wx / TILE_SIZE);
  const r = Math.floor(wy / tile_h);
  if (c < 0 || c >= map.cols || r < 0 || r >= map.rows) return false;
  return map.grid[r][c] === TILE.STEPPING_STONE;
}

function is_in_stone_territory(map, wx, wy, tile_h) {
  if (is_stone_tile_at(map, wx, wy, tile_h)) return true;
  const m = STONE_TERRITORY_BLEED_PX;
  return (
    is_stone_tile_at(map, wx - m, wy, tile_h) ||
    is_stone_tile_at(map, wx + m, wy, tile_h) ||
    is_stone_tile_at(map, wx, wy - m, tile_h) ||
    is_stone_tile_at(map, wx, wy + m, tile_h)
  );
}

function build_stone_open_mask(map, surface, ox, oy, bw, bh) {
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

function make_stone_verts(cx, cy, rx, ry, seed) {
  const n_verts = 5 + Math.floor(hash_pixel(seed, 1, 701) * 3);
  const tilt = (hash_pixel(seed, 2, 709) - 0.5) * 0.72;
  const cos_t = Math.cos(tilt);
  const sin_t = Math.sin(tilt);
  const base_angle = hash_pixel(seed, 3, 719) * Math.PI * 2;
  const verts = [];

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

function build_local_crack(top_mask, dims, spec) {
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

function find_dist_up(top_mask, lw, lx, ly, max_d) {
  for (let d = 1; d <= max_d; d += 1) {
    if (ly - d >= 0 && top_mask[(ly - d) * lw + lx] === 1) return d;
  }
  return 0;
}

function mark_stone_clearance(occupied_mask, bw, bh, gx, gy) {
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

function shade_layer_stone_top(data, gidx, local, spec) {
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

function shade_layer_stone_wall(data, gidx, dist_up, wh, spec, gx) {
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

function rasterize_stone_top(verts, bounds, spec) {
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

function is_stone_footprint_clear(ctx, bounds, top_mask, wall_h) {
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

function commit_stone_pixels(ctx, bounds, raster, spec) {
  const { map, surface, ox, oy, bw, bh, open_mask, occupied_mask, solid_mask, img_data, north_rim } = ctx;
  const { x0, y0, lw, lh } = bounds;
  const { top_mask, wall_h } = raster;
  const crack_mask = build_local_crack(top_mask, { lw, lh, x0, y0 }, spec);
  const full_spec = {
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

function try_place_stone(ctx, spec) {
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

  const bounds = { x0, y0, y1_top, lw: x1 - x0 + 1, lh: y1_full - y0 + 1 };
  const raster = rasterize_stone_top(verts, bounds, spec);
  if (raster.top_count < 18) return false;
  if (!is_stone_footprint_clear(ctx, bounds, raster.top_mask, raster.wall_h)) return false;

  commit_stone_pixels(ctx, bounds, raster, spec);
  placed_stones.push({ cx: spec.cx, cy: spec.cy, rx: spec.rx, ry: spec.ry, seed: spec.seed });
  return true;
}

function populate_anchor_stones(ctx, cells, tile_h) {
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

function populate_seam_bridgers(ctx, cells, cell_set, tile_h) {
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
];

function populate_companion_stones(ctx) {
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

function get_stepping_stone_layer(map, surface) {
  if (stone_layer_cache.has(surface)) return stone_layer_cache.get(surface);

  const cells = [];
  const cell_set = new Set();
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
  const img = context.createImageData(bw, bh);

  const ctx = {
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
  const layer = { canvas, ox, oy, north_rim: ctx.north_rim };
  stone_layer_cache.set(surface, layer);
  return layer;
}

function draw_stepping_stone_layer(context, map, surface, world_time) {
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

function draw_wooden_bridge_tile(context, map, cell) {
  const { c, r, tx: tile_x, ty: tile_y, tile_h } = cell;
  const is_west_end = !is_water_tile(map, c - 1, r);
  const is_east_end = !is_water_tile(map, c + 1, r);

  context.fillStyle = "rgba(10, 22, 34, 0.42)";
  context.fillRect(tile_x, tile_y + tile_h - 1, TILE_SIZE, 6);

  context.fillStyle = "#5c3b20";
  context.fillRect(tile_x, tile_y - 2, TILE_SIZE, tile_h + 4);
  for (let px = 0; px < TILE_SIZE; px += 8) {
    context.fillStyle = px % 16 === 0 ? "#8e5d34" : "#7a4e2a";
    context.fillRect(tile_x + px, tile_y + 2, 7, tile_h - 4);
    context.fillStyle = "#422915";
    context.fillRect(tile_x + px + 7, tile_y + 2, 1, tile_h - 4);
  }
  context.fillStyle = "#694121";
  context.fillRect(tile_x, tile_y - 5, TILE_SIZE, 5);
  context.fillRect(tile_x, tile_y + tile_h, TILE_SIZE, 5);
  context.fillStyle = "#a67342";
  context.fillRect(tile_x, tile_y - 5, TILE_SIZE, 2);
  context.fillRect(tile_x, tile_y + tile_h, TILE_SIZE, 2);

  context.fillStyle = "#4a2e17";
  if (is_west_end) {
    context.fillRect(tile_x, tile_y - 10, 7, 11);
    context.fillRect(tile_x, tile_y + tile_h - 2, 7, 11);
  }
  if (is_east_end) {
    context.fillRect(tile_x + TILE_SIZE - 7, tile_y - 10, 7, 11);
    context.fillRect(tile_x + TILE_SIZE - 7, tile_y + tile_h - 2, 7, 11);
  }
}

function draw_interior_stone_wall_tile(context, tx, ty, tile_h) {
  context.fillStyle = "#4a4e57";
  context.fillRect(tx, ty, TILE_SIZE, tile_h);
  context.fillStyle = "#6b707a";
  context.fillRect(tx, ty, TILE_SIZE, 10);
  context.fillStyle = "#2f333a";
  context.fillRect(tx, ty + 10, TILE_SIZE, 2);
  context.fillRect(tx, ty + 26, TILE_SIZE, 2);
  context.fillRect(tx, ty + tile_h - 3, TILE_SIZE, 3);
  context.fillRect(tx + 20, ty + 10, 2, 16);
  context.fillRect(tx + 48, ty + 10, 2, 16);
  context.fillRect(tx + 8, ty + 26, 2, tile_h - 29);
  context.fillRect(tx + 36, ty + 26, 2, tile_h - 29);
}

function draw_tile_cell(context, map, cell, world_sprites) {
  const { c, r, tx, ty, tile_h } = cell;
  const t = map.grid[r][c];
  if (t === TILE.GRASS || t === TILE.FOREST || t === TILE.PATH || t === TILE.WATER || t === TILE.SHALLOW_WATER || t === TILE.STEPPING_STONE) {
    return;
  } else if (t === TILE.BRIDGE) {
    draw_wooden_bridge_tile(context, map, cell);
  } else if (t === TILE.WOOD_FLOOR) {
    context.drawImage(world_sprites.wood_floor, tx, ty, TILE_SIZE, tile_h);
  } else if (t === TILE.WALL) {
    draw_interior_stone_wall_tile(context, tx, ty, tile_h);
  }
}

function draw_home_ambient(context, map, surface, state) {
  const { tile_h, world_time, player } = state;

  for (let r = 2; r < map.rows - 1; r += 1) {
    for (let c = 1; c < map.cols - 2; c += 1) {
      const t = map.grid[r][c];
      if (t !== TILE.GRASS && t !== TILE.FOREST) continue;
      const hash = (r * 73 + c * 37) % 17;

      if (hash === 0 || hash === 5) {
        const fx = c * TILE_SIZE + 14 + ((hash * 7) % 30);
        const fy = r * tile_h + 10 + ((hash * 11) % 24);
        const biome = sample_surface_biome(surface, fx + 1, fy + 3);
        if (!can_host_foliage(biome)) continue;

        context.fillStyle = biome.palette[0];
        context.fillRect(fx, fy + 3, 3, 1);
        context.fillStyle = hash === 0 ? "#d4b86a" : "#c97b8e";
        context.fillRect(fx, fy, 3, 3);
        context.fillStyle = "#e0d9b8";
        context.fillRect(fx + 1, fy + 1, 1, 1);
      } else if (hash === 9 || hash === 12) {
        const bx = c * TILE_SIZE + 12 + Math.floor(hash_pixel(c, r, 211) * (TILE_SIZE - 24));
        const by = r * tile_h + 12 + Math.floor(hash_pixel(c, r, 223) * (tile_h - 18));
        const biome = sample_surface_biome(surface, bx, by);
        const biome_above = sample_surface_biome(surface, bx, by - 2);
        if (!can_host_foliage(biome) || !can_host_foliage(biome_above)) continue;

        draw_grass_tuft(context, { bx, by, biome, seed: r * 31 + c * 17, world_time });
      }
    }
  }

  if (map.dummy_pos) {
    const dx = Math.round(map.dummy_pos.x);
    const dy = Math.round(map.dummy_pos.y * PROJECTION_Y);
    context.fillStyle = "rgba(122, 83, 48, 0.55)";
    context.beginPath();
    context.ellipse(dx, dy + 2, 42, 24, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#5c3b20";
    context.fillRect(dx - 38, dy - 18, 5, 16);
    context.fillRect(dx + 34, dy - 18, 5, 16);
    context.fillRect(dx - 38, dy - 14, 14, 3);
    context.fillRect(dx + 25, dy - 14, 14, 3);
  }

  if (map.house?.door && player) {
    const door_x = Math.round(map.house.door.x);
    const door_y = Math.round(map.house.door.y * PROJECTION_Y);
    const dist = Math.hypot(player.x - map.house.door.x, player.y - map.house.door.y);
    context.fillStyle = "rgba(255, 224, 140, 0.25)";
    context.beginPath();
    context.ellipse(door_x, door_y, 24, 10, 0, 0, Math.PI * 2);
    context.fill();
    if (dist < 72) {
      context.fillStyle = "#ffe599";
      context.font = "bold 11px ui-monospace, monospace";
      context.textAlign = "center";
      context.fillText("↑ Enter", door_x, door_y - 46);
      context.textAlign = "left";
    }
  }
}

function draw_interior_details(context, tile_h) {
  const hx = 5 * TILE_SIZE;
  const hy = tile_h - 14;
  context.fillStyle = "#2b2420";
  context.fillRect(hx - 22, hy - 12, 44, 22);
  context.fillStyle = "#ff9d3b";
  context.fillRect(hx - 10, hy - 4, 20, 10);
  context.fillStyle = "#ffe57f";
  context.fillRect(hx - 6, hy - 2, 12, 6);

  context.fillStyle = "#d9c8a9";
  context.fillRect(1.1 * TILE_SIZE, 4.1 * tile_h, 16, 18);
  context.fillRect(1.4 * TILE_SIZE, 4.25 * tile_h, 14, 16);
  context.fillStyle = "#9e8c6e";
  context.fillRect(1.1 * TILE_SIZE + 4, 4.1 * tile_h + 4, 8, 2);

  const rug_x = 3.5 * TILE_SIZE;
  const rug_y = 3.2 * tile_h;
  const rug_w = 3 * TILE_SIZE;
  const rug_h = 2.0 * tile_h;
  context.fillStyle = "#7a322d";
  context.fillRect(rug_x, rug_y, rug_w, rug_h);
  context.strokeStyle = "#c9a459";
  context.lineWidth = 3;
  context.strokeRect(rug_x + 4, rug_y + 4, rug_w - 8, rug_h - 8);

  context.fillStyle = "rgba(255, 224, 150, 0.3)";
  context.fillRect(4 * TILE_SIZE, 6.8 * tile_h, 2 * TILE_SIZE, tile_h * 1.2);
  context.fillStyle = "#ffe599";
  context.font = "bold 11px ui-monospace, monospace";
  context.textAlign = "center";
  context.fillText("↓ Exit", 5 * TILE_SIZE, 7.35 * tile_h);
  context.textAlign = "left";
}

export function draw_tile_map(context, map, world_sprites, world_time, player, camera = null) {
  const tile_h = Math.round(TILE_SIZE * PROJECTION_Y);
  context.imageSmoothingEnabled = false;

  let surface = null;
  if (map.id === "home") {
    surface = get_ground_surface(map);
    context.drawImage(surface.canvas, 0, 0);
    draw_water_overlay(context, map, surface, world_time, camera);
    draw_stepping_stone_layer(context, map, surface, world_time);
  }

  for (let r = 0; r < map.rows; r += 1) {
    const ty = r * tile_h;
    for (let c = 0; c < map.cols; c += 1) {
      draw_tile_cell(context, map, { c, r, tx: c * TILE_SIZE, ty, tile_h }, world_sprites);
    }
  }

  if (map.id === "home" && surface) {
    draw_home_ambient(context, map, surface, { tile_h, world_time, player });
  } else if (map.id === "mill_interior") {
    draw_interior_details(context, tile_h);
  }
}

export function draw_house_and_wheel(context, house, world_sprites, world_time) {
  const foot_x = Math.round(house.x);
  const foot_y = Math.round(house.y * PROJECTION_Y);
  const w = house.width;
  const h = house.height;
  context.fillStyle = "rgba(10, 12, 16, 0.32)";
  context.beginPath();
  context.ellipse(foot_x, foot_y + 4, w * 0.46, 18, 0, 0, Math.PI * 2);
  context.fill();

  context.imageSmoothingEnabled = false;
  context.drawImage(world_sprites.watermill_house, foot_x - Math.round(w / 2), foot_y - h + 16, w, h);

  // Subtle animated splash foam directly underneath the baked-in waterwheel
  const wheel_foam_x = foot_x - 66;
  const wheel_foam_y = foot_y - 16;
  const splash = (Math.sin(world_time * 9) * 0.5 + 0.5) * 6;
  context.fillStyle = "rgba(220, 245, 255, 0.65)";
  context.fillRect(wheel_foam_x - 16 - splash * 0.4, wheel_foam_y, 32 + splash * 0.8, 4);
  context.fillStyle = "rgba(255, 255, 255, 0.45)";
  context.fillRect(wheel_foam_x - 10, wheel_foam_y + 4, 20, 2);

  // Chimney smoke wisps aligned directly over the chimney mouth
  const chimney_x = foot_x + 56;
  const chimney_y = foot_y - h + 20;
  for (let i = 0; i < 3; i += 1) {
    const t = (world_time * 0.45 + i * 0.33) % 1;
    const sx = chimney_x + Math.sin(world_time * 2 + i * 2) * 5 + t * 12;
    const sy = chimney_y - t * 30;
    const sr = 3 + t * 7;
    context.fillStyle = `rgba(225, 230, 238, ${(1 - t) * 0.45})`;
    context.beginPath();
    context.arc(sx, sy, sr, 0, Math.PI * 2);
    context.fill();
  }
}

export function draw_tree(context, tree, world_sprites) {
  const foot_x = Math.round(tree.x);
  const foot_y = Math.round(tree.y * PROJECTION_Y);
  const sprite = tree.kind === "pine" ? world_sprites.tree_pine : world_sprites.tree_oak;
  const size = tree.kind === "pine" ? 96 : 92;

  context.fillStyle = "rgba(10, 12, 16, 0.35)";
  context.beginPath();
  context.ellipse(foot_x, foot_y + 2, 24, 9, 0, 0, Math.PI * 2);
  context.fill();

  context.imageSmoothingEnabled = false;
  context.drawImage(sprite, foot_x - Math.round(size / 2), foot_y - size + 12, size, size);
}

export function draw_furniture_item(context, item, world_sprites) {
  const foot_x = Math.round(item.x);
  const foot_y = Math.round(item.y * PROJECTION_Y);
  const sprite = world_sprites[item.kind];
  if (!sprite) return;
  const size = item.kind === "millstone" ? 72 : 76;

  context.fillStyle = "rgba(10, 12, 16, 0.32)";
  context.beginPath();
  context.ellipse(foot_x, foot_y + 4, 24, 10, 0, 0, Math.PI * 2);
  context.fill();

  context.imageSmoothingEnabled = false;
  context.drawImage(sprite, foot_x - Math.round(size / 2), foot_y - size + 18, size, size);
}
