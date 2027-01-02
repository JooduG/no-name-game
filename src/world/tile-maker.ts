import { build_biome_buffer, fbm2, hash_pixel, type BiomeBuffers } from "./biome-field.ts";
import {
  BANK_WALL_DARK_RGB,
  BANK_WALL_LIP_RGB,
  BANK_WALL_RGB,
  BIOME_LIST,
  EXTRA_ROLES,
  PALETTE_RGB,
  SEAM_PATCHES,
  STAMPS,
  WEAVES,
  WEAVE_RGB,
  type BiomeDefinition,
  type ColorTriple,
} from "./biomes.ts";
import type { GameMap } from "./maps.ts";
import { PROJECTION_Y, TILE_SIZE } from "./world.ts";

export interface GroundSurface extends BiomeBuffers {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  tile_h: number;
}

const CELL_W = 10;
const CELL_H = 7;
const MACRO_FREQ = 0.012;
const SOFT_DITHER_MARGIN = 0.14;
const SEAM_PATCH_MARGIN = 0.28;

const ground_cache = new Map<string, GroundSurface>();

function write_pixel(data: Uint8ClampedArray, idx: number, rgb: ColorTriple): void {
  const off = idx * 4;
  data[off] = rgb[0];
  data[off + 1] = rgb[1];
  data[off + 2] = rgb[2];
  data[off + 3] = 255;
}

function sample_base_weave(biome: BiomeDefinition, x: number, y: number, margin: number): ColorTriple {
  const id = biome.id;
  const weave = biome.weave_type ? WEAVES[biome.weave_type] : null;
  if (!weave) return PALETTE_RGB[id][1];

  const row = Math.floor(y / weave.cell_h);
  const stagger = (row & 1) * Math.floor(weave.cell_w / 2);
  const col = Math.floor((x + stagger) / weave.cell_w);
  const lx = (x + stagger) % weave.cell_w;
  const ly = y % weave.cell_h;
  const is_bar = lx < weave.bar_w && ly < weave.bar_h;

  if (is_bar) {
    const macro = fbm2(x * 0.015, y * 0.015, 7);
    if (hash_pixel(col, row, 17 + id) < weave.density + macro * 0.15) {
      if (biome.border_style === "crisp" && margin > 0.72) {
        return PALETTE_RGB[id][2]; // slightly calmer/lighter worn center track
      }
      return WEAVE_RGB[id];
    }
  }
  return PALETTE_RGB[id][1];
}

function render_base_weave_and_seams(data: Uint8ClampedArray, buffers: BiomeBuffers, width: number, height: number): void {
  const { biome_buf, second_buf, margin_buf } = buffers;

  for (let y = 0; y < height; y += 1) {
    const row_off = y * width;
    for (let x = 0; x < width; x += 1) {
      const idx = row_off + x;
      let id = biome_buf[idx];
      const sec_id = second_buf[idx];
      const margin = margin_buf[idx];

      // Ordered 2x2 checkerboard dither along soft biome seams
      if (
        margin < SOFT_DITHER_MARGIN &&
        BIOME_LIST[id].border_style !== "crisp" &&
        BIOME_LIST[sec_id].border_style !== "crisp" &&
        Boolean(BIOME_LIST[id].is_water) === Boolean(BIOME_LIST[sec_id].is_water)
      ) {
        if ((((x >> 1) + (y >> 1)) & 1) === 0) {
          id = sec_id;
        }
      }

      const biome = BIOME_LIST[id];
      let color = sample_base_weave(biome, x, y, margin);

      // 3/4 recessed path elevation: chunky 2px grass teeth on top lip
      if (y >= 2 && biome.border_style === "crisp") {
        const up1_id = biome_buf[idx - width];
        const up2_id = biome_buf[idx - width * 2];
        const up1 = BIOME_LIST[up1_id];
        const up2 = BIOME_LIST[up2_id];

        if (up1.priority > biome.priority && up1.border_style === "overhang") {
          color = ((x >> 1) & 1) === 0 ? PALETTE_RGB[up1_id][1] : PALETTE_RGB[id][0];
        } else if (up2.priority > biome.priority && up2.border_style === "overhang") {
          color = PALETTE_RGB[id][0];
        }
      }

      // Bottom lip: no dark outline — grass steps 1px upward in 2px chunks
      if (y < height - 1 && biome.border_style === "crisp") {
        const down_id = biome_buf[idx + width];
        const down = BIOME_LIST[down_id];
        if (down.priority > biome.priority && ((x >> 1) & 1) === 0) {
          color = PALETTE_RGB[down_id][1];
        }
      }

      write_pixel(data, idx, color);
    }
  }
}

function is_water_pixel(water_mask: Uint8Array, width: number, height: number, x: number, y: number): boolean {
  const cx = Math.min(Math.max(x, 0), width - 1);
  const cy = Math.min(Math.max(y, 0), height - 1);
  return water_mask[cy * width + cx] === 1;
}

function land_distance(
  mask_grid: { water_mask: Uint8Array; width: number; height: number },
  x: number,
  y: number,
  step_x: number,
  step_y: number,
  max_dist: number,
): number {
  const { water_mask, width, height } = mask_grid;
  for (let d = 1; d <= max_dist; d += 1) {
    if (!is_water_pixel(water_mask, width, height, x + step_x * d, y + step_y * d)) {
      return d;
    }
  }
  return 0;
}

function render_water_banks(data: Uint8ClampedArray, buffers: BiomeBuffers, width: number, height: number): void {
  const { biome_buf, water_mask } = buffers;
  const mask_grid = { water_mask, width, height };
  for (let y = 0; y < height; y += 1) {
    const row_off = y * width;
    for (let x = 0; x < width; x += 1) {
      const idx = row_off + x;
      if (water_mask[idx] !== 1) continue;

      const water_shadow = PALETTE_RGB[biome_buf[idx]][0];
      let wall_color: ColorTriple | null = null;
      let shadow_color: ColorTriple | null = null;

      const dn = land_distance(mask_grid, x, y, 0, -1, 8);
      if (dn === 1) wall_color = BANK_WALL_LIP_RGB;
      else if (dn >= 2 && dn <= 4) wall_color = BANK_WALL_RGB;
      else if (dn === 5) wall_color = BANK_WALL_DARK_RGB;
      else if (dn >= 6) shadow_color = water_shadow;

      const ds = land_distance(mask_grid, x, y, 0, 1, 4);
      if (ds >= 1 && ds <= 3) wall_color = wall_color ?? BANK_WALL_RGB;
      else if (ds === 4) wall_color = wall_color ?? BANK_WALL_LIP_RGB;

      const dw = land_distance(mask_grid, x, y, -1, 0, 7);
      if (dw >= 1 && dw <= 4) wall_color = wall_color ?? BANK_WALL_RGB;
      else if (dw === 5) wall_color = wall_color ?? BANK_WALL_DARK_RGB;
      else if (dw >= 6) shadow_color = shadow_color ?? water_shadow;

      const de = land_distance(mask_grid, x, y, 1, 0, 7);
      if (de >= 1 && de <= 4) wall_color = wall_color ?? BANK_WALL_RGB;
      else if (de === 5) wall_color = wall_color ?? BANK_WALL_DARK_RGB;
      else if (de >= 6) shadow_color = shadow_color ?? water_shadow;

      // 8-neighbor diagonal mitering so inner/outer corners join solidly
      for (const sx of [-1, 1]) {
        const dn_diag = land_distance(mask_grid, x, y, sx, -1, 5);
        if (dn_diag === 1) wall_color = wall_color ?? BANK_WALL_LIP_RGB;
        else if (dn_diag >= 2 && dn_diag <= 4) wall_color = wall_color ?? BANK_WALL_RGB;
        else if (dn_diag === 5) wall_color = wall_color ?? BANK_WALL_DARK_RGB;

        const ds_diag = land_distance(mask_grid, x, y, sx, 1, 4);
        if (ds_diag >= 1 && ds_diag <= 3) wall_color = wall_color ?? BANK_WALL_RGB;
        else if (ds_diag === 4) wall_color = wall_color ?? BANK_WALL_LIP_RGB;
      }

      const final_color = wall_color ?? shadow_color;
      if (final_color) {
        write_pixel(data, idx, final_color);
      }
    }
  }
}

function stamp_seam_patches(data: Uint8ClampedArray, buffers: BiomeBuffers, width: number, height: number): void {
  const { biome_buf, second_buf, margin_buf } = buffers;
  const patch_w = 12;
  const patch_h = 8;
  const cells_x = Math.floor(width / patch_w);
  const cells_y = Math.floor(height / patch_h);

  for (let cy = 0; cy < cells_y; cy += 1) {
    for (let cx = 0; cx < cells_x; cx += 1) {
      const px = cx * patch_w + Math.floor(hash_pixel(cx, cy, 51) * 4);
      const py = cy * patch_h + Math.floor(hash_pixel(cx, cy, 53) * 3);
      const idx = py * width + px;
      const id = biome_buf[idx];
      const sec_id = second_buf[idx];
      if (margin_buf[idx] >= SEAM_PATCH_MARGIN || id === sec_id) continue;
      if (BIOME_LIST[id].is_water || BIOME_LIST[sec_id].is_water) continue;
      if (BIOME_LIST[id].border_style === "crisp" || BIOME_LIST[sec_id].border_style === "crisp") continue;

      const mask = SEAM_PATCHES[Math.floor(hash_pixel(cx, cy, 59) * SEAM_PATCHES.length)];
      const rgb = PALETTE_RGB[sec_id][1];
      for (let sy = 0; sy < mask.length; sy += 1) {
        const ty = py + sy;
        if (ty < 0 || ty >= height) continue;
        const row = mask[sy];
        for (let sx = 0; sx < row.length; sx += 1) {
          if (row[sx] !== "1") continue;
          const tx = px + sx;
          if (tx < 0 || tx >= width) continue;
          const target_idx = ty * width + tx;
          if (!BIOME_LIST[biome_buf[target_idx]].is_water && BIOME_LIST[biome_buf[target_idx]].border_style !== "crisp") {
            write_pixel(data, target_idx, rgb);
          }
        }
      }
    }
  }
}

interface StampInfo {
  px: number;
  py: number;
  stamp: readonly string[];
  id: number;
  is_shaded: boolean;
  flip_x: boolean;
}

function blit_stamp(data: Uint8ClampedArray, biome_buf: Uint8Array, dims: { width: number; height: number }, stamp_info: StampInfo): void {
  const { width, height } = dims;
  const { px, py, stamp, id, is_shaded, flip_x } = stamp_info;
  const biome = BIOME_LIST[id];
  const palette = PALETTE_RGB[id];

  for (let sy = 0; sy < stamp.length; sy += 1) {
    const ty = py + sy;
    if (ty < 0 || ty >= height) continue;
    const row = stamp[sy];
    const row_len = row.length;
    for (let sx = 0; sx < row_len; sx += 1) {
      const ch = row[flip_x ? row_len - 1 - sx : sx];
      if (ch === "0") continue;
      const tx = px + sx;
      if (tx < 0 || tx >= width) continue;
      const idx = ty * width + tx;
      const target = BIOME_LIST[biome_buf[idx]];
      if (target.is_water) continue;
      if (target.id !== id && target.border_style === "crisp" && sy > 1) continue;
      if (target.id !== id && target.priority > biome.priority && biome.border_style === "crisp") continue;

      const role = Number(ch);
      if (EXTRA_ROLES[role]) {
        write_pixel(data, idx, EXTRA_ROLES[role]);
      } else {
        const color_idx = is_shaded ? Math.max(0, role - 1) : role;
        write_pixel(data, idx, palette[Math.min(color_idx, 3)]);
      }
    }
  }
}

function stamp_noise_driven_clusters(data: Uint8ClampedArray, buffers: BiomeBuffers, width: number, height: number): void {
  const { biome_buf, margin_buf } = buffers;
  const dims = { width, height };
  const cells_x = Math.floor(width / CELL_W);
  const cells_y = Math.floor(height / CELL_H);

  for (let cy = 0; cy < cells_y; cy += 1) {
    for (let cx = 0; cx < cells_x; cx += 1) {
      const px = cx * CELL_W + Math.floor(hash_pixel(cx, cy, 31) * (CELL_W - 4));
      const py = cy * CELL_H + Math.floor(hash_pixel(cx, cy, 37) * (CELL_H - 3));
      const idx = py * width + px;
      const id = biome_buf[idx];
      const biome = BIOME_LIST[id];
      if (biome.is_water) continue;
      const margin = margin_buf[idx];
      const macro = fbm2(px * MACRO_FREQ, py * MACRO_FREQ, 7);

      let density: number;
      let is_shaded: boolean;
      if (biome.border_style === "crisp") {
        density = margin > 0.72 ? 0.1 : margin < 0.45 ? 0.4 : biome.motif_density;
        is_shaded = margin < 0.45;
      } else {
        density = macro > 0.22 ? 0.6 : 0.06;
        is_shaded = macro < -0.15;
      }
      if (hash_pixel(cx, cy, 41) > density) continue;

      const stamp_name = biome.motifs[Math.floor(hash_pixel(cx, cy, 29) * biome.motifs.length)];
      const stamp = STAMPS[stamp_name];
      if (!stamp) continue;

      const flip_x = hash_pixel(cx, cy, 47) < 0.5;
      blit_stamp(data, biome_buf, dims, { px, py, stamp, id, is_shaded, flip_x });
    }
  }
}

export function get_ground_surface(map: GameMap): GroundSurface {
  const cached = ground_cache.get(map.id);
  if (cached) return cached;

  const tile_h = Math.round(TILE_SIZE * PROJECTION_Y);
  const width = map.cols * TILE_SIZE;
  const height = map.rows * tile_h;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d");
  if (!context) throw new Error("Failed to acquire 2D canvas context for ground surface");
  const image_data = context.createImageData(width, height);
  const buffers = build_biome_buffer(map, tile_h);

  render_base_weave_and_seams(image_data.data, buffers, width, height);
  render_water_banks(image_data.data, buffers, width, height);
  stamp_seam_patches(image_data.data, buffers, width, height);
  stamp_noise_driven_clusters(image_data.data, buffers, width, height);

  context.putImageData(image_data, 0, 0);
  const surface: GroundSurface = {
    canvas,
    biome_buf: buffers.biome_buf,
    second_buf: buffers.second_buf,
    margin_buf: buffers.margin_buf,
    water_mask: buffers.water_mask,
    width,
    height,
    tile_h,
  };
  ground_cache.set(map.id, surface);
  return surface;
}
