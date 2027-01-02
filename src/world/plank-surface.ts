import { hash_pixel } from "./biome-field.ts";
import { WOOD_PALETTES, type WoodPaletteKey } from "./wood-palette.ts";
import { TILE_SIZE } from "./world.ts";

export type PlankOrientation = "vertical" | "horizontal";
export type PlankTone = "bridge" | "interior_light";

interface PlankOptions {
  palette: WoodPaletteKey;
  orientation: PlankOrientation;
  tone: PlankTone;
  width: number;
  height: number;
  seed?: number;
}

type Rgb = readonly [number, number, number];

const plank_cache = new Map<string, HTMLCanvasElement>();

function parse_hex(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function lift_rgb(rgb: Rgb, r_add: number, g_add: number, b_add: number): Rgb {
  return [Math.min(245, rgb[0] + r_add), Math.min(245, rgb[1] + g_add), Math.min(245, rgb[2] + b_add)];
}

function get_wood_tones(palette: WoodPaletteKey, tone: PlankTone): readonly [Rgb, Rgb, Rgb, Rgb] {
  const raw = WOOD_PALETTES[palette].map(parse_hex);
  if (tone === "interior_light") {
    return [raw[0], lift_rgb(raw[1], 22, 16, 11), lift_rgb(raw[2], 22, 16, 11), lift_rgb(raw[3], 22, 16, 11)];
  }
  return [raw[0], raw[1], raw[2], raw[3]];
}

function write_px(data: Uint8ClampedArray, width: number, x: number, y: number, rgb: Rgb): void {
  const off = (y * width + x) * 4;
  data[off] = rgb[0];
  data[off + 1] = rgb[1];
  data[off + 2] = rgb[2];
  data[off + 3] = 255;
}

export function rasterize_plank_tile(options: PlankOptions): Uint8ClampedArray {
  const { palette, orientation, tone, width, height, seed = 0 } = options;
  const tones = get_wood_tones(palette, tone);
  const data = new Uint8ClampedArray(width * height * 4);

  if (orientation === "vertical") {
    const plank_w = 8;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const plank_idx = Math.floor(x / plank_w);
        const lx = x % plank_w;
        if (lx === plank_w - 1) {
          write_px(data, width, x, y, tones[0]);
          continue;
        }
        const grain = hash_pixel(x, Math.floor(y / 6), (401 + seed + plank_idx) | 0);
        let rgb = plank_idx % 2 === 0 ? tones[3] : tones[2];
        if (lx === 0 && plank_idx % 2 === 0) {
          rgb = tones[3];
        } else if (grain < 0.16) {
          rgb = tones[1];
        } else if (grain > 0.88) {
          rgb = tones[3];
        }
        write_px(data, width, x, y, rgb);
      }
    }
    return data;
  }

  // Horizontal floorboards with staggered vertical butt-joints
  const board_h = 9;
  for (let y = 0; y < height; y += 1) {
    const board_idx = Math.floor(y / board_h);
    const ly = y % board_h;
    const joint_offset = Math.floor(hash_pixel(board_idx, seed, 419) * width);
    const joint_period = 28 + Math.floor(hash_pixel(board_idx, seed, 421) * 16);

    for (let x = 0; x < width; x += 1) {
      const is_h_seam = ly === board_h - 1;
      const is_v_joint = (x + joint_offset) % joint_period === 0;
      if (is_h_seam || is_v_joint) {
        write_px(data, width, x, y, tones[0]);
        continue;
      }
      const board_seg = Math.floor((x + joint_offset) / joint_period);
      const seg_tone = hash_pixel(board_seg, board_idx, (431 + seed) | 0);
      const grain = hash_pixel(Math.floor(x / 6), y, (439 + seed + board_idx) | 0);
      let rgb = seg_tone > 0.55 ? tones[3] : tones[2];
      if (ly === 0) {
        rgb = tones[3];
      } else if (grain < 0.14) {
        rgb = tones[1];
      }
      write_px(data, width, x, y, rgb);
    }
  }
  return data;
}

export function get_plank_tile_canvas(palette: WoodPaletteKey, orientation: PlankOrientation, tone: PlankTone, tile_h: number): HTMLCanvasElement {
  const key = `${palette}|${orientation}|${tone}|${TILE_SIZE}x${tile_h}`;
  const cached = plank_cache.get(key);
  if (cached) return cached;

  const canvas = document.createElement("canvas");
  canvas.width = TILE_SIZE;
  canvas.height = tile_h;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Failed to acquire 2D canvas context for plank tile");

  const data = rasterize_plank_tile({ palette, orientation, tone, width: TILE_SIZE, height: tile_h });
  context.putImageData(new ImageData(new Uint8ClampedArray(data), TILE_SIZE, tile_h), 0, 0);
  plank_cache.set(key, canvas);
  return canvas;
}
