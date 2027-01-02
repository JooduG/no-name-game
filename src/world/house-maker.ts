import { fbm2, hash_pixel } from "./biome-field.ts";
import {
  get_house_dimensions,
  resolve_house_wood_palette,
  ROOF_PALETTES,
  TRIM_PALETTES,
  WALL_PALETTES,
  type HouseDefinition,
  type HouseDimensions,
} from "./houses.ts";
import { get_wood_palette, type WoodPaletteKey } from "./wood-palette.ts";
import { TILE_SIZE } from "./world.ts";

type Rgb = readonly [number, number, number];

export interface HouseSurface {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  dims: HouseDimensions;
}

const house_cache = new Map<string, HouseSurface>();

function parse_hex(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function write_px(data: Uint8ClampedArray, width: number, height: number, x: number, y: number, rgb: Rgb): void {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  if (ix < 0 || iy < 0 || ix >= width || iy >= height) return;
  const off = (iy * width + ix) * 4;
  data[off] = rgb[0];
  data[off + 1] = rgb[1];
  data[off + 2] = rgb[2];
  data[off + 3] = 255;
}

function fill_rect(data: Uint8ClampedArray, dims: { width: number; height: number }, rect: { x: number; y: number; w: number; h: number }, rgb: Rgb): void {
  for (let py = rect.y; py < rect.y + rect.h; py += 1) {
    for (let px = rect.x; px < rect.x + rect.w; px += 1) {
      write_px(data, dims.width, dims.height, px, py, rgb);
    }
  }
}

function house_seed(house: HouseDefinition): number {
  let h = (Math.imul(house.col, 73856093) ^ Math.imul(house.row, 19349663)) >>> 0;
  for (let i = 0; i < house.id.length; i += 1) {
    h = Math.imul(h ^ house.id.charCodeAt(i), 0x01000193) >>> 0;
  }
  return h;
}

function paint_plaster_wall(data: Uint8ClampedArray, house: HouseDefinition, dims: HouseDimensions, seed: number): void {
  const wall_def = WALL_PALETTES[house.wall_palette];
  const wall_rgb = wall_def.palette.map(parse_hex);
  const weave_rgb = parse_hex(wall_def.weave_color);
  const plinth_rgb = TRIM_PALETTES[house.trim_palette].plinth.map(parse_hex);
  const seed_ox = (seed & 0x3ff) * 1.7;
  const seed_oy = ((seed >>> 10) & 0x3ff) * 1.3;
  const fbm_salt = 97 + (seed & 0xfff);
  const weave_salt = (131 + seed) | 0;

  const x0 = dims.eave_pad_x;
  const x1 = x0 + dims.width_px;
  const y0 = dims.roof_h;
  const y1 = dims.total_h;
  const plinth_y = y1 - 6;

  for (let y = y0; y < plinth_y; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const mottle = fbm2((x + seed_ox) * 0.06, (y + seed_oy) * 0.06, fbm_salt);
      let rgb = wall_rgb[1];
      if (mottle > 0.28) rgb = wall_rgb[3];
      else if (mottle > 0.05) rgb = wall_rgb[2];
      else if (mottle < -0.25) rgb = wall_rgb[0];

      // Subtle staggered horizontal plaster weave
      const row = Math.floor(y / 3);
      const stagger = (row & 1) * 4;
      const lx = (x + stagger) % 8;
      if (y % 3 === 0 && lx < 3 && hash_pixel(x, row, weave_salt) < 0.35) {
        rgb = weave_rgb;
      }

      // Eave drop shadow directly beneath the thatched overhang
      if (y < y0 + 3) {
        rgb = wall_rgb[0];
      }
      write_px(data, dims.canvas_w, dims.canvas_h, x, y, rgb);
    }
  }

  // Coursed stone foundation plinth along the bottom 6px
  for (let y = plinth_y; y < y1; y += 1) {
    const course = Math.floor((y - plinth_y) / 3);
    const mortar_y = (y - plinth_y) % 3 === 2;
    const offset = (course & 1) * 6;
    for (let x = x0; x < x1; x += 1) {
      const mortar_x = (x + offset) % 12 === 0;
      const rgb = mortar_y || mortar_x ? plinth_rgb[0] : (y - plinth_y) % 3 === 0 ? plinth_rgb[2] : plinth_rgb[1];
      write_px(data, dims.canvas_w, dims.canvas_h, x, y, rgb);
    }
  }
}

function paint_beam(data: Uint8ClampedArray, dims: HouseDimensions, rect: { x: number; y: number; w: number; h: number }, beam_rgb: Rgb[]): void {
  const buf = { width: dims.canvas_w, height: dims.canvas_h };
  fill_rect(data, buf, rect, beam_rgb[1]);
  // Top/left highlight and bottom/right shadow for crisp pixel-art bevel
  if (rect.w >= rect.h) {
    fill_rect(data, buf, { x: rect.x, y: rect.y, w: rect.w, h: 1 }, beam_rgb[2]);
    fill_rect(data, buf, { x: rect.x, y: rect.y + rect.h - 1, w: rect.w, h: 1 }, beam_rgb[0]);
  } else {
    fill_rect(data, buf, { x: rect.x, y: rect.y, w: 1, h: rect.h }, beam_rgb[2]);
    fill_rect(data, buf, { x: rect.x + rect.w - 1, y: rect.y, w: 1, h: rect.h }, beam_rgb[0]);
  }
}

function paint_timber_framing(data: Uint8ClampedArray, house: HouseDefinition, dims: HouseDimensions, beam_rgb: Rgb[]): void {
  const x0 = dims.eave_pad_x;
  const x1 = x0 + dims.width_px;
  const y0 = dims.roof_h;
  const plinth_y = dims.total_h - 6;
  const mid_y = y0 + Math.round((plinth_y - y0) * 0.52);

  // Horizontal top beam, mid-rail, and bottom sill
  paint_beam(data, dims, { x: x0, y: y0 + 2, w: dims.width_px, h: 5 }, beam_rgb);
  paint_beam(data, dims, { x: x0, y: mid_y, w: dims.width_px, h: 4 }, beam_rgb);
  paint_beam(data, dims, { x: x0, y: plinth_y - 3, w: dims.width_px, h: 3 }, beam_rgb);

  // Vertical corner posts and per-tile bay posts
  paint_beam(data, dims, { x: x0, y: y0, w: 6, h: plinth_y - y0 }, beam_rgb);
  paint_beam(data, dims, { x: x1 - 6, y: y0, w: 6, h: plinth_y - y0 }, beam_rgb);
  for (let i = 1; i < house.width_tiles; i += 1) {
    const bx = x0 + i * TILE_SIZE - 2;
    paint_beam(data, dims, { x: bx, y: y0, w: 5, h: plinth_y - y0 }, beam_rgb);
  }

  // Diagonal corner braces clipped flush to both the top beam (dy=0) and corner posts (dx=0)
  const brace_len = 14;
  const brace_thick = 4;
  for (let dy = 0; dy < brace_len + brace_thick; dy += 1) {
    for (let dx = 0; dx < brace_len + brace_thick; dx += 1) {
      const d = dx + dy - (brace_len - 1);
      if (d < 0 || d >= brace_thick) continue;
      const rgb = d === 0 ? beam_rgb[2] : d === brace_thick - 1 ? beam_rgb[0] : beam_rgb[1];
      write_px(data, dims.canvas_w, dims.canvas_h, x0 + 6 + dx, y0 + 7 + dy, rgb);
      write_px(data, dims.canvas_w, dims.canvas_h, x1 - 7 - dx, y0 + 7 + dy, rgb);
    }
  }
}

function paint_arched_doorway(data: Uint8ClampedArray, house: HouseDefinition, dims: HouseDimensions, beam_rgb: Rgb[]): void {
  if (!house.door) return;
  const trim = TRIM_PALETTES[house.trim_palette];
  const plinth_rgb = trim.plinth.map(parse_hex);
  const iron_rgb = parse_hex("#2d3138");

  const door_w = 28;
  const door_h = 40;
  const frame = 4;
  const door_cx = dims.eave_pad_x + Math.round((house.door.col_offset + 0.5) * TILE_SIZE);
  const left = door_cx - Math.floor(door_w / 2);
  const top = dims.total_h - door_h;
  const arch_rows = 7;

  // Stepped integer-pixel arch profile (how many px inset on each side per row)
  const arch_inset = (dy: number): number => {
    if (dy >= arch_rows) return 0;
    const t = arch_rows - dy;
    if (t >= 6) return 8;
    if (t >= 5) return 5;
    if (t >= 4) return 3;
    if (t >= 2) return 2;
    return 1;
  };

  for (let dy = -frame; dy < door_h; dy += 1) {
    const py = top + dy;
    const outer_inset = dy < 0 ? arch_inset(0) + Math.abs(dy) * 2 - 2 : arch_inset(dy);
    const outer_l = left - frame + Math.max(0, outer_inset);
    const outer_r = left + door_w + frame - Math.max(0, outer_inset);
    const inner_inset = dy < 0 ? 999 : arch_inset(dy + 1);
    const inner_l = left + inner_inset;
    const inner_r = left + door_w - inner_inset;

    for (let px = outer_l; px < outer_r; px += 1) {
      if (dy >= 0 && px >= inner_l && px < inner_r) {
        // Recessed vertical wood planks inside the doorway
        const plank_idx = px - left;
        const is_seam = plank_idx % 7 === 0;
        const is_shadow = dy < 2 || px === inner_l || px === inner_r - 1;
        let rgb = is_seam || is_shadow ? beam_rgb[0] : plank_idx % 7 === 1 ? beam_rgb[2] : beam_rgb[1];
        // Iron latch knob on the right-middle of the door
        if (px >= door_cx + 7 && px <= door_cx + 9 && py >= top + 21 && py <= top + 23) {
          rgb = iron_rgb;
        }
        write_px(data, dims.canvas_w, dims.canvas_h, px, py, rgb);
      } else {
        // Dark oak doorway frame
        const is_edge = px === outer_l || px === outer_r - 1 || dy === -frame;
        write_px(data, dims.canvas_w, dims.canvas_h, px, py, is_edge ? beam_rgb[0] : beam_rgb[3]);
      }
    }
  }

  // Stone doorstep threshold flush with bottom of wall
  const buf = { width: dims.canvas_w, height: dims.canvas_h };
  fill_rect(data, buf, { x: door_cx - 17, y: dims.total_h - 4, w: 34, h: 4 }, plinth_rgb[1]);
  fill_rect(data, buf, { x: door_cx - 17, y: dims.total_h - 4, w: 34, h: 1 }, plinth_rgb[2]);
  fill_rect(data, buf, { x: door_cx - 17, y: dims.total_h - 1, w: 34, h: 1 }, plinth_rgb[0]);
}

/**
 * Samples organic domain-warped straw bundles flowing diagonally down-and-outward
 * from the center ridge toward the eaves (no repeating grid).
 */
function sample_thatch_straw(x: number, y: number, cx: number, side: -1 | 0 | 1, thatch_rgb: Rgb[], seed: number): Rgb {
  const salt = 211 + (seed & 0xfff);
  const dx = side === -1 ? cx - x : side === 1 ? x - cx : 0;

  let along: number;
  let across: number;
  if (side === 0) {
    along = y;
    across = x;
  } else {
    along = dx * 0.72 + y * 0.68;
    across = y * 0.72 - dx * 0.68;
  }

  const warp = fbm2(across * 0.045, along * 0.035, salt) * 14;
  const wave = Math.sin((along + warp) * 0.45) * 0.35;
  const strands = fbm2(along * 0.05, across * 0.22, salt + 17) * 0.55;
  const ridge_shade = side !== 0 && dx < 9 ? -0.22 * (1 - dx / 9) : 0;
  const value = wave + strands + ridge_shade;

  if (value < -0.58) return thatch_rgb[0];
  if (value < -0.1) return thatch_rgb[1];
  if (value < 0.28) return thatch_rgb[2];
  return thatch_rgb[3];
}

function paint_slope_back_roof(data: Uint8ClampedArray, house: HouseDefinition, dims: HouseDimensions, seed: number): void {
  const thatch_rgb = ROOF_PALETTES[house.roof_palette].palette.map(parse_hex);
  const eave_salt = (241 + seed) | 0;
  const cx = Math.floor(dims.canvas_w / 2);

  for (let y = 0; y < dims.roof_h; y += 1) {
    const dist_from_eave = dims.roof_h - 1 - y;
    const slope_inset = Math.floor(dist_from_eave / 8);
    const x0 = slope_inset;
    const x1 = dims.canvas_w - slope_inset;

    // Thick bundled golden thatch ridge crown along the top 6px
    if (y < 6) {
      const rgb = y <= 1 ? thatch_rgb[3] : y === 5 ? thatch_rgb[1] : thatch_rgb[2];
      for (let x = x0; x < x1; x += 1) {
        write_px(data, dims.canvas_w, dims.canvas_h, x, y, rgb);
      }
      continue;
    }

    for (let x = x0; x < x1; x += 1) {
      // Soft undulating eave lobes (6px wide, stepping 0..3px)
      const lobe = Math.floor(x / 6);
      const eave_drop = Math.floor(hash_pixel(lobe, 0, eave_salt) * 3.2);
      const eave_bottom = dims.roof_h - 1 - eave_drop;
      if (y > eave_bottom) continue;

      const is_outer_edge = x === x0 || x === x1 - 1;
      const is_eave_under = y >= eave_bottom - 2;
      let rgb: Rgb;
      if (is_eave_under) {
        rgb = y === eave_bottom ? thatch_rgb[0] : thatch_rgb[1];
      } else if (is_outer_edge) {
        rgb = thatch_rgb[1];
      } else {
        rgb = sample_thatch_straw(x, y, cx, 0, thatch_rgb, seed);
      }
      write_px(data, dims.canvas_w, dims.canvas_h, x, y, rgb);
    }
  }
}

function paint_gable_triangle(
  data: Uint8ClampedArray,
  house: HouseDefinition,
  dims: HouseDimensions,
  seed: number,
  beam_rgb: Rgb[],
  gable_peak_y: number,
): void {
  const wall_def = WALL_PALETTES[house.wall_palette];
  const wall_rgb = wall_def.palette.map(parse_hex);
  const weave_rgb = parse_hex(wall_def.weave_color);
  const seed_ox = (seed & 0x3ff) * 1.7;
  const seed_oy = ((seed >>> 10) & 0x3ff) * 1.3;
  const fbm_salt = 97 + (seed & 0xfff);
  const weave_salt = (131 + seed) | 0;

  const cx = Math.floor(dims.canvas_w / 2);
  const x0 = dims.eave_pad_x;
  const x1 = x0 + dims.width_px;
  const half_wall = dims.width_px / 2;
  const gable_h = Math.max(1, dims.roof_h - gable_peak_y);
  const collar_y = gable_peak_y + Math.round(gable_h * 0.56);

  for (let y = gable_peak_y; y < dims.roof_h; y += 1) {
    const t = (y - gable_peak_y) / gable_h;
    const span = Math.round(t * half_wall);
    const gx0 = Math.max(x0, cx - span);
    const gx1 = Math.min(x1 - 1, cx + span);

    for (let x = gx0; x <= gx1; x += 1) {
      const dist_edge = Math.min(x - gx0, gx1 - x);
      if (dist_edge < 5) {
        const rgb = dist_edge === 0 || dist_edge === 4 ? beam_rgb[0] : dist_edge === 1 ? beam_rgb[2] : beam_rgb[1];
        write_px(data, dims.canvas_w, dims.canvas_h, x, y, rgb);
        continue;
      }
      if (Math.abs(x - cx) <= 2) {
        const rgb = x === cx - 2 ? beam_rgb[2] : x === cx + 2 ? beam_rgb[0] : beam_rgb[1];
        write_px(data, dims.canvas_w, dims.canvas_h, x, y, rgb);
        continue;
      }
      if (y >= collar_y && y < collar_y + 4) {
        const rgb = y === collar_y ? beam_rgb[2] : y === collar_y + 3 ? beam_rgb[0] : beam_rgb[1];
        write_px(data, dims.canvas_w, dims.canvas_h, x, y, rgb);
        continue;
      }

      const mottle = fbm2((x + seed_ox) * 0.06, (y + seed_oy) * 0.06, fbm_salt);
      let rgb = wall_rgb[1];
      if (mottle > 0.28) rgb = wall_rgb[3];
      else if (mottle > 0.05) rgb = wall_rgb[2];
      else if (mottle < -0.25) rgb = wall_rgb[0];

      const row = Math.floor(y / 3);
      const stagger = (row & 1) * 4;
      if (y % 3 === 0 && (x + stagger) % 8 < 3 && hash_pixel(x, row, weave_salt) < 0.35) {
        rgb = weave_rgb;
      }
      if (dist_edge < 7) {
        rgb = wall_rgb[0];
      }
      write_px(data, dims.canvas_w, dims.canvas_h, x, y, rgb);
    }
  }
}

function paint_gable_front_roof(data: Uint8ClampedArray, house: HouseDefinition, dims: HouseDimensions, seed: number, beam_rgb: Rgb[]): void {
  const thatch_rgb = ROOF_PALETTES[house.roof_palette].palette.map(parse_hex);
  const eave_salt = (257 + seed) | 0;
  const cx = Math.floor(dims.canvas_w / 2);
  const half_canvas = Math.floor(dims.canvas_w / 2);
  const shoulder_y = Math.round(dims.roof_h * 0.42);
  const half_w_shoulder = Math.round(dims.canvas_w * 0.44);
  const gable_peak_y = Math.round(dims.roof_h * 0.44);

  for (let y = 0; y < dims.roof_h; y += 1) {
    let half_w: number;
    if (y < shoulder_y) {
      half_w = 3 + Math.round((y / Math.max(1, shoulder_y)) * (half_w_shoulder - 3));
    } else {
      half_w = half_w_shoulder + Math.round(((y - shoulder_y) / Math.max(1, dims.roof_h - shoulder_y)) * (half_canvas - half_w_shoulder));
    }
    const left_jitter = Math.floor(hash_pixel(0, Math.floor(y / 3), eave_salt) * 3);
    const right_jitter = Math.floor(hash_pixel(1, Math.floor(y / 3), eave_salt) * 3);
    const lx0 = Math.max(0, cx - half_w + left_jitter);
    const rx1 = Math.min(dims.canvas_w - 1, cx + half_w - right_jitter);

    for (let x = lx0; x <= rx1; x += 1) {
      const lobe = Math.floor(x / 5);
      const eave_drop = Math.floor(hash_pixel(lobe, 0, eave_salt) * 3);
      const eave_bottom = dims.roof_h - 1 - eave_drop;
      if (y > eave_bottom) continue;

      const is_outer = x === lx0 || x === rx1;
      const is_eave_under = y >= eave_bottom - 2;
      const is_ridge_beam = y <= gable_peak_y + 2 && Math.abs(x - cx) <= 2;
      let rgb: Rgb;
      if (is_ridge_beam) {
        rgb = Math.abs(x - cx) === 2 ? beam_rgb[0] : x === cx ? beam_rgb[2] : beam_rgb[1];
      } else if (is_eave_under) {
        rgb = y === eave_bottom ? thatch_rgb[0] : thatch_rgb[1];
      } else if (is_outer) {
        rgb = thatch_rgb[1];
      } else {
        const side: -1 | 1 = x < cx ? -1 : 1;
        rgb = sample_thatch_straw(x, y, cx, side, thatch_rgb, seed);
      }
      write_px(data, dims.canvas_w, dims.canvas_h, x, y, rgb);
    }
  }

  paint_gable_triangle(data, house, dims, seed, beam_rgb, gable_peak_y);

  // Fluffy overhanging thatch tufts drooping slightly past the left/right gable corners
  const x0 = dims.eave_pad_x;
  const x1 = x0 + dims.width_px;
  for (let x = 0; x < dims.canvas_w; x += 1) {
    if (x >= x0 + 6 && x <= x1 - 7) continue;
    const drop = 2 + Math.floor(hash_pixel(Math.floor(x / 2), 9, eave_salt) * 4);
    for (let dy = 0; dy < drop; dy += 1) {
      const py = dims.roof_h + dy;
      const rgb = dy === drop - 1 ? thatch_rgb[0] : dy === 0 ? thatch_rgb[2] : thatch_rgb[1];
      write_px(data, dims.canvas_w, dims.canvas_h, x, py, rgb);
    }
  }
}

export function rasterize_house_pixels(
  house: HouseDefinition,
  tile_h: number,
  map_wood_palette?: WoodPaletteKey,
): { data: Uint8ClampedArray; width: number; height: number } {
  const dims = get_house_dimensions(house, tile_h);
  const seed = house_seed(house);
  const wood_key = resolve_house_wood_palette(house, map_wood_palette);
  const beam_rgb = get_wood_palette(wood_key).map(parse_hex);
  const data = new Uint8ClampedArray(dims.canvas_w * dims.canvas_h * 4);
  paint_plaster_wall(data, house, dims, seed);
  paint_timber_framing(data, house, dims, beam_rgb);
  paint_arched_doorway(data, house, dims, beam_rgb);
  if (house.roof_shape === "gable_front") {
    paint_gable_front_roof(data, house, dims, seed, beam_rgb);
  } else {
    paint_slope_back_roof(data, house, dims, seed);
  }
  return { data, width: dims.canvas_w, height: dims.canvas_h };
}

function cache_key(house: HouseDefinition, tile_h: number, map_wood_palette?: WoodPaletteKey): string {
  return [
    house.id,
    house.col,
    house.row,
    house.width_tiles,
    house.depth_tiles,
    house.wall_height_tiles,
    house.roof_height_tiles,
    house.roof_shape ?? "slope_back",
    house.wall_palette,
    house.roof_palette,
    house.trim_palette,
    resolve_house_wood_palette(house, map_wood_palette),
    house.door ? `${house.door.col_offset}:${house.door.radius}` : "none",
    tile_h,
  ].join("|");
}

export function get_house_surface(house: HouseDefinition, tile_h: number, map_wood_palette?: WoodPaletteKey): HouseSurface {
  const key = cache_key(house, tile_h, map_wood_palette);
  const cached = house_cache.get(key);
  if (cached) return cached;

  const dims = get_house_dimensions(house, tile_h);
  const canvas = document.createElement("canvas");
  canvas.width = dims.canvas_w;
  canvas.height = dims.canvas_h;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Failed to acquire 2D canvas context for house surface");

  const { data, width, height } = rasterize_house_pixels(house, tile_h, map_wood_palette);
  const image_data = new ImageData(new Uint8ClampedArray(data), width, height);
  context.putImageData(image_data, 0, 0);

  const surface: HouseSurface = { canvas, width, height, dims };
  house_cache.set(key, surface);
  return surface;
}
