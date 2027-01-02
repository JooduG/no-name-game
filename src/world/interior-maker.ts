import { fbm2, hash_pixel } from "./biome-field.ts";
import { TRIM_PALETTES, WALL_PALETTES } from "./houses.ts";
import { get_interior_dimensions, type InteriorDefinition, type InteriorDimensions } from "./interiors.ts";
import { rasterize_plank_tile } from "./plank-surface.ts";
import { DEFAULT_WOOD_PALETTE } from "./wood-palette.ts";
import { TILE_SIZE } from "./world.ts";

type Rgb = readonly [number, number, number];

export interface InteriorSurface {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  dims: InteriorDimensions;
}

const interior_cache = new Map<string, InteriorSurface>();
const SIDE_WALL_THICKNESS = 12;
const FRONT_WALL_HEIGHT = 14;

function parse_hex(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function interior_seed(def: InteriorDefinition): number {
  let h = (Math.imul(def.cols, 73856093) ^ Math.imul(def.rows, 19349663)) >>> 0;
  for (let i = 0; i < def.id.length; i += 1) {
    h = Math.imul(h ^ def.id.charCodeAt(i), 0x01000193) >>> 0;
  }
  return h;
}

function write_px(data: Uint8ClampedArray, dims: InteriorDimensions, x: number, y: number, rgb: Rgb): void {
  if (x < 0 || y < 0 || x >= dims.width || y >= dims.height) return;
  const off = (y * dims.width + x) * 4;
  data[off] = rgb[0];
  data[off + 1] = rgb[1];
  data[off + 2] = rgb[2];
  data[off + 3] = 255;
}

function fill_rect(data: Uint8ClampedArray, dims: InteriorDimensions, rect: { x: number; y: number; w: number; h: number }, rgb: Rgb): void {
  for (let py = rect.y; py < rect.y + rect.h; py += 1) {
    for (let px = rect.x; px < rect.x + rect.w; px += 1) {
      write_px(data, dims, px, py, rgb);
    }
  }
}

function paint_floor_tile(
  data: Uint8ClampedArray,
  dims: InteriorDimensions,
  tile_data: Uint8ClampedArray,
  pos: { tx: number; ty: number; tile_h: number },
): void {
  const { tx, ty, tile_h } = pos;
  for (let sy = 0; sy < tile_h; sy += 1) {
    const dy = ty + sy;
    if (dy < 0 || dy >= dims.height) continue;
    for (let sx = 0; sx < TILE_SIZE; sx += 1) {
      const dx = tx + sx;
      if (dx < 0 || dx >= dims.width) continue;
      const src_off = (sy * TILE_SIZE + sx) * 4;
      const dst_off = (dy * dims.width + dx) * 4;
      data[dst_off] = tile_data[src_off];
      data[dst_off + 1] = tile_data[src_off + 1];
      data[dst_off + 2] = tile_data[src_off + 2];
      data[dst_off + 3] = 255;
    }
  }
}

function paint_interior_floor(data: Uint8ClampedArray, def: InteriorDefinition, dims: InteriorDimensions, tile_h: number, seed: number): void {
  const door_set = new Set(def.door_cols);
  for (let r = 1; r < def.rows - 1; r += 1) {
    const ty = dims.top_pad + r * tile_h;
    for (let c = 1; c < def.cols - 1; c += 1) {
      const tile_data = rasterize_plank_tile({
        palette: DEFAULT_WOOD_PALETTE,
        orientation: "horizontal",
        tone: def.floor_tone,
        width: TILE_SIZE,
        height: tile_h,
        seed: (seed + r * 31 + c * 17) | 0,
      });
      paint_floor_tile(data, dims, tile_data, { tx: c * TILE_SIZE, ty, tile_h });
    }
  }

  // Extend wood floor across the open south doorway columns
  const door_ty = dims.top_pad + (def.rows - 1) * tile_h;
  for (const c of door_set) {
    const tile_data = rasterize_plank_tile({
      palette: DEFAULT_WOOD_PALETTE,
      orientation: "horizontal",
      tone: def.floor_tone,
      width: TILE_SIZE,
      height: tile_h,
      seed: (seed + 991 + c * 17) | 0,
    });
    paint_floor_tile(data, dims, tile_data, { tx: c * TILE_SIZE, ty: door_ty, tile_h });
  }
}

function paint_north_wall(data: Uint8ClampedArray, def: InteriorDefinition, dims: InteriorDimensions, seed: number): void {
  const wall_def = WALL_PALETTES[def.wall_palette];
  const wall_rgb = wall_def.palette.map(parse_hex);
  const weave_rgb = parse_hex(wall_def.weave_color);
  const beam_rgb = TRIM_PALETTES[def.trim_palette].beam.map(parse_hex);

  const seed_ox = (seed & 0x3ff) * 1.7;
  const seed_oy = ((seed >>> 10) & 0x3ff) * 1.3;
  const fbm_salt = 101 + (seed & 0xfff);
  const weave_salt = (149 + seed) | 0;

  const x0 = dims.floor_x0;
  const x1 = dims.floor_x1;
  const wall_bottom = dims.wall_h;
  const mid_y = Math.round(wall_bottom * 0.52);

  for (let y = 0; y < wall_bottom; y += 1) {
    for (let x = x0; x < x1; x += 1) {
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
      write_px(data, dims, x, y, rgb);
    }
  }

  // Dark oak horizontal beams: top cap, mid-rail, and baseboard
  fill_rect(data, dims, { x: x0, y: 0, w: x1 - x0, h: 5 }, beam_rgb[1]);
  fill_rect(data, dims, { x: x0, y: 0, w: x1 - x0, h: 1 }, beam_rgb[2]);
  fill_rect(data, dims, { x: x0, y: 4, w: x1 - x0, h: 1 }, beam_rgb[0]);

  fill_rect(data, dims, { x: x0, y: mid_y, w: x1 - x0, h: 4 }, beam_rgb[1]);
  fill_rect(data, dims, { x: x0, y: mid_y, w: x1 - x0, h: 1 }, beam_rgb[2]);
  fill_rect(data, dims, { x: x0, y: mid_y + 3, w: x1 - x0, h: 1 }, beam_rgb[0]);

  fill_rect(data, dims, { x: x0, y: wall_bottom - 4, w: x1 - x0, h: 4 }, beam_rgb[1]);
  fill_rect(data, dims, { x: x0, y: wall_bottom - 4, w: x1 - x0, h: 1 }, beam_rgb[2]);
  fill_rect(data, dims, { x: x0, y: wall_bottom - 1, w: x1 - x0, h: 1 }, beam_rgb[0]);

  // Vertical corner posts and interior bay posts
  fill_rect(data, dims, { x: x0, y: 0, w: 6, h: wall_bottom }, beam_rgb[1]);
  fill_rect(data, dims, { x: x0 + 5, y: 0, w: 1, h: wall_bottom }, beam_rgb[0]);
  fill_rect(data, dims, { x: x1 - 6, y: 0, w: 6, h: wall_bottom }, beam_rgb[1]);
  fill_rect(data, dims, { x: x1 - 6, y: 0, w: 1, h: wall_bottom }, beam_rgb[0]);
  for (let c = 2; c < def.cols - 1; c += 1) {
    const bx = c * TILE_SIZE - 2;
    fill_rect(data, dims, { x: bx, y: 0, w: 5, h: wall_bottom }, beam_rgb[1]);
    fill_rect(data, dims, { x: bx, y: 0, w: 1, h: wall_bottom }, beam_rgb[2]);
    fill_rect(data, dims, { x: bx + 4, y: 0, w: 1, h: wall_bottom }, beam_rgb[0]);
  }

  // Subtle floor shadow under the north baseboard
  for (let x = x0; x < x1; x += 1) {
    for (let dy = 0; dy < 3; dy += 1) {
      const py = wall_bottom + dy;
      if (py >= dims.height) continue;
      const off = (py * dims.width + x) * 4;
      const factor = dy === 0 ? 0.65 : dy === 1 ? 0.82 : 0.92;
      data[off] = Math.round(data[off] * factor);
      data[off + 1] = Math.round(data[off + 1] * factor);
      data[off + 2] = Math.round(data[off + 2] * factor);
    }
  }
}

function paint_cutaway_side_and_front_walls(data: Uint8ClampedArray, def: InteriorDefinition, dims: InteriorDimensions): void {
  const beam_rgb = TRIM_PALETTES[def.trim_palette].beam.map(parse_hex);
  const wall_rgb = WALL_PALETTES[def.wall_palette].palette.map(parse_hex);
  const side_h = dims.floor_y1 + FRONT_WALL_HEIGHT;
  const west_x = dims.floor_x0 - SIDE_WALL_THICKNESS;
  const east_x = dims.floor_x1;

  // West cutaway side wall
  fill_rect(data, dims, { x: west_x, y: 0, w: SIDE_WALL_THICKNESS, h: side_h }, beam_rgb[1]);
  fill_rect(data, dims, { x: west_x, y: 0, w: 2, h: side_h }, beam_rgb[0]);
  fill_rect(data, dims, { x: west_x + 2, y: 0, w: 2, h: side_h }, beam_rgb[2]);
  fill_rect(data, dims, { x: dims.floor_x0 - 3, y: 0, w: 3, h: dims.floor_y1 }, wall_rgb[0]);

  // East cutaway side wall
  fill_rect(data, dims, { x: east_x, y: 0, w: SIDE_WALL_THICKNESS, h: side_h }, beam_rgb[1]);
  fill_rect(data, dims, { x: east_x + SIDE_WALL_THICKNESS - 2, y: 0, w: 2, h: side_h }, beam_rgb[0]);
  fill_rect(data, dims, { x: east_x + SIDE_WALL_THICKNESS - 4, y: 0, w: 2, h: side_h }, beam_rgb[2]);
  fill_rect(data, dims, { x: east_x, y: 0, w: 3, h: dims.floor_y1 }, wall_rgb[0]);

  // South low cutaway front wall flanking the open doorway columns
  const door_set = new Set(def.door_cols);
  const front_y = dims.floor_y1;
  for (let x = west_x; x < east_x + SIDE_WALL_THICKNESS; x += 1) {
    const col = Math.floor(x / TILE_SIZE);
    if (door_set.has(col) && x >= dims.floor_x0 && x < dims.floor_x1) continue;
    for (let dy = 0; dy < FRONT_WALL_HEIGHT; dy += 1) {
      let rgb = beam_rgb[1];
      if (dy < 3) rgb = wall_rgb[0];
      else if (dy === 3 || dy === 4) rgb = beam_rgb[2];
      else if (dy >= FRONT_WALL_HEIGHT - 2) rgb = beam_rgb[0];
      write_px(data, dims, x, front_y + dy, rgb);
    }
  }

  // Crisp dark oak door jamb caps flanking the open doorway
  for (const c of def.door_cols) {
    if (!door_set.has(c - 1)) {
      fill_rect(data, dims, { x: c * TILE_SIZE - 3, y: front_y, w: 3, h: FRONT_WALL_HEIGHT }, beam_rgb[0]);
    }
    if (!door_set.has(c + 1)) {
      fill_rect(data, dims, { x: (c + 1) * TILE_SIZE, y: front_y, w: 3, h: FRONT_WALL_HEIGHT }, beam_rgb[0]);
    }
  }
}

export function rasterize_interior_pixels(
  def: InteriorDefinition,
  tile_h: number,
): { data: Uint8ClampedArray; width: number; height: number; dims: InteriorDimensions } {
  const dims = get_interior_dimensions(def, tile_h);
  const seed = interior_seed(def);
  const data = new Uint8ClampedArray(dims.width * dims.height * 4);
  paint_interior_floor(data, def, dims, tile_h, seed);
  paint_north_wall(data, def, dims, seed);
  paint_cutaway_side_and_front_walls(data, def, dims);
  return { data, width: dims.width, height: dims.height, dims };
}

export function get_interior_surface(def: InteriorDefinition, tile_h: number): InteriorSurface {
  const key = [
    def.id,
    def.cols,
    def.rows,
    def.wall_height_tiles,
    def.wall_palette,
    def.trim_palette,
    def.floor_palette,
    def.floor_tone,
    def.door_cols.join(","),
    tile_h,
  ].join("|");
  const cached = interior_cache.get(key);
  if (cached) return cached;

  const { data, width, height, dims } = rasterize_interior_pixels(def, tile_h);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Failed to acquire 2D canvas context for interior surface");
  context.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);

  const surface: InteriorSurface = { canvas, width, height, dims };
  interior_cache.set(key, surface);
  return surface;
}
