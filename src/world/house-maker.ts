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

interface StrandOptions {
  start_x: number;
  start_y: number;
  dx: number;
  dy: number;
  len: number;
  rgb: Rgb;
  tip_rgb: Rgb;
  allow_eave_extend: boolean;
}

function draw_straw_strand(data: Uint8ClampedArray, dims: HouseDimensions, mask: Uint8Array, strand: StrandOptions): void {
  let outside_steps = 0;
  for (let i = 0; i < strand.len; i += 1) {
    const px = Math.round(strand.start_x + strand.dx * i);
    const py = Math.round(strand.start_y + strand.dy * i);
    if (px < 0 || px >= dims.canvas_w || py < 0 || py >= dims.canvas_h) break;
    const inside = py < dims.roof_h && mask[py * dims.canvas_w + px] === 1;
    if (!inside) {
      if (!strand.allow_eave_extend || outside_steps >= 4) break;
      outside_steps += 1;
    }
    const is_tip = i === strand.len - 1 && outside_steps > 0;
    write_px(data, dims.canvas_w, dims.canvas_h, px, py, is_tip ? strand.tip_rgb : strand.rgb);
  }
}

function paint_straw_strands(
  data: Uint8ClampedArray,
  dims: HouseDimensions,
  mask: Uint8Array,
  options: { cx: number; mode: "gable_front" | "slope_back"; thatch_rgb: Rgb[]; seed: number; slope_dx?: number; slope_dy?: number },
): void {
  const { cx, mode, thatch_rgb, seed, slope_dx = 0, slope_dy = 1 } = options;
  const passes: Array<{ tone: number; min_len: number; span_len: number; rate: number; salt: number }> = [
    { tone: 1, min_len: 9, span_len: 9, rate: 0.78, salt: 307 },
    { tone: 2, min_len: 8, span_len: 8, rate: 0.62, salt: 317 },
    { tone: 3, min_len: 6, span_len: 8, rate: 0.56, salt: 331 },
  ];

  for (const pass of passes) {
    const salt = (pass.salt + seed) | 0;
    for (let gy = 0; gy < dims.roof_h; gy += 3) {
      const eave_factor = gy / Math.max(1, dims.roof_h);
      for (let gx = 0; gx < dims.canvas_w; gx += 3) {
        const jx = Math.floor(hash_pixel(gx, gy, salt) * 3) - 1;
        const jy = Math.floor(hash_pixel(gx, gy, salt + 13) * 3) - 1;
        const sx = gx + jx;
        const sy = gy + jy;
        if (sx < 0 || sx >= dims.canvas_w || sy < 0 || sy >= dims.roof_h) continue;
        if (mask[sy * dims.canvas_w + sx] !== 1) continue;
        if (mode === "gable_front" && Math.abs(sx - cx) <= 2) continue;

        const spawn = hash_pixel(gx, gy, salt + 29);
        const rate = Math.min(0.95, pass.rate + eave_factor * 0.16);
        if (spawn > rate) continue;

        const len = pass.min_len + Math.floor(hash_pixel(gx, gy, salt + 41) * pass.span_len);
        const jitter = (hash_pixel(gx, gy, salt + 53) - 0.5) * 0.14;
        const dx = mode === "slope_back" ? jitter : (sx < cx ? -1 : 1) * (slope_dx + jitter * 0.4);
        const dy = mode === "slope_back" ? 1 : slope_dy - jitter * 0.4;
        const near_eave = sy >= dims.roof_h - 10 || sx < 10 || sx > dims.canvas_w - 11;

        draw_straw_strand(data, dims, mask, {
          start_x: sx,
          start_y: sy,
          dx,
          dy,
          len,
          rgb: thatch_rgb[pass.tone],
          tip_rgb: thatch_rgb[0],
          allow_eave_extend: near_eave,
        });
      }
    }
  }
}

function paint_slope_back_roof(data: Uint8ClampedArray, house: HouseDefinition, dims: HouseDimensions, seed: number): void {
  const thatch_rgb = ROOF_PALETTES[house.roof_palette].palette.map(parse_hex);
  const eave_salt = (241 + seed) | 0;
  const cx = Math.floor(dims.canvas_w / 2);
  const mask = new Uint8Array(dims.canvas_w * dims.roof_h);

  for (let y = 0; y < dims.roof_h; y += 1) {
    const dist_from_eave = dims.roof_h - 1 - y;
    const slope_inset = Math.floor(dist_from_eave / 8);
    const x0 = slope_inset;
    const x1 = dims.canvas_w - slope_inset;

    for (let x = x0; x < x1; x += 1) {
      const lobe = Math.floor(x / 6);
      const eave_drop = Math.floor(hash_pixel(lobe, 0, eave_salt) * 3.2);
      const eave_bottom = dims.roof_h - 1 - eave_drop;
      if (y > eave_bottom) continue;

      mask[y * dims.canvas_w + x] = 1;
      const rgb = y < 2 ? thatch_rgb[3] : y >= eave_bottom - 2 ? thatch_rgb[1] : thatch_rgb[2];
      write_px(data, dims.canvas_w, dims.canvas_h, x, y, rgb);
    }
  }

  paint_straw_strands(data, dims, mask, { cx, mode: "slope_back", thatch_rgb, seed });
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
      if (dist_edge < 11) {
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
  const gable_peak_y = Math.round(dims.roof_h * 0.44);
  const half_wall = dims.width_px / 2;
  const gable_h = Math.max(1, dims.roof_h - gable_peak_y);
  const slope_len = Math.hypot(half_wall, gable_h);
  const slope_dx = half_wall / slope_len;
  const slope_dy = gable_h / slope_len;
  const half_w_shoulder = Math.round(dims.canvas_w * 0.44);
  const shoulder_y = Math.min(dims.roof_h - 8, Math.round(((half_w_shoulder - 3) * gable_h) / half_wall));
  const mask = new Uint8Array(dims.canvas_w * dims.roof_h);

  for (let y = 0; y < dims.roof_h; y += 1) {
    let half_w: number;
    if (y < shoulder_y) {
      half_w = 3 + Math.round((y / Math.max(1, shoulder_y)) * (half_w_shoulder - 3));
    } else {
      half_w = half_w_shoulder + Math.round(((y - shoulder_y) / Math.max(1, dims.roof_h - shoulder_y)) * (half_canvas - half_w_shoulder));
    }
    const lobe_y = Math.floor(y / 5);
    const left_jitter = Math.floor(hash_pixel(0, lobe_y, eave_salt) * 3);
    const right_jitter = Math.floor(hash_pixel(1, lobe_y, eave_salt) * 3);
    const lx0 = Math.max(0, cx - half_w + left_jitter);
    const rx1 = Math.min(dims.canvas_w - 1, cx + half_w - right_jitter);

    for (let x = lx0; x <= rx1; x += 1) {
      const lobe = Math.floor(x / 5);
      const eave_drop = Math.floor(hash_pixel(lobe, 0, eave_salt) * 3);
      const eave_bottom = dims.roof_h - 1 - eave_drop;
      if (y > eave_bottom) continue;

      mask[y * dims.canvas_w + x] = 1;
      const dist_outer = Math.min(x - lx0, rx1 - x);
      const is_rim = dist_outer < 10 || y >= eave_bottom - 5;
      const is_cushion = y < dims.roof_h * 0.45 && dist_outer > 14;
      const rgb = is_rim ? thatch_rgb[1] : is_cushion ? thatch_rgb[3] : thatch_rgb[2];
      write_px(data, dims.canvas_w, dims.canvas_h, x, y, rgb);
    }
  }

  paint_straw_strands(data, dims, mask, { cx, mode: "gable_front", thatch_rgb, seed, slope_dx, slope_dy });

  // Crisp dark oak center ridge beam painted over the strands
  for (let y = 0; y <= gable_peak_y + 2; y += 1) {
    for (let dx = -2; dx <= 2; dx += 1) {
      const rgb = Math.abs(dx) === 2 ? beam_rgb[0] : dx === 0 ? beam_rgb[2] : beam_rgb[1];
      write_px(data, dims.canvas_w, dims.canvas_h, cx + dx, y, rgb);
    }
  }

  paint_gable_triangle(data, house, dims, seed, beam_rgb, gable_peak_y);

  // Thick cut-thatch lip overhanging both sloping gable edges
  const x0 = dims.eave_pad_x;
  const x1 = x0 + dims.width_px;
  for (let y = Math.max(0, gable_peak_y - 4); y < dims.roof_h + 4; y += 1) {
    const t = Math.max(0, (y - gable_peak_y) / gable_h);
    const span = Math.round(t * half_wall);
    const gx0 = Math.max(x0, cx - span);
    const gx1 = Math.min(x1 - 1, cx + span);
    const lip_h = 5 + (Math.floor(hash_pixel(Math.floor(y / 4), 7, eave_salt) * 3) - 1);

    for (let dy = 0; dy < lip_h; dy += 1) {
      const py = y - 2 + dy;
      if (py < 0 || py >= dims.canvas_h) continue;
      const rgb = dy >= lip_h - 1 ? thatch_rgb[0] : dy <= 1 ? thatch_rgb[2] : thatch_rgb[1];
      write_px(data, dims.canvas_w, dims.canvas_h, gx0 - 2, py, rgb);
      write_px(data, dims.canvas_w, dims.canvas_h, gx0 - 1, py, rgb);
      write_px(data, dims.canvas_w, dims.canvas_h, gx0, py, rgb);
      write_px(data, dims.canvas_w, dims.canvas_h, gx1, py, rgb);
      write_px(data, dims.canvas_w, dims.canvas_h, gx1 + 1, py, rgb);
      write_px(data, dims.canvas_w, dims.canvas_h, gx1 + 2, py, rgb);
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
