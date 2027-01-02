import { hash_pixel, type BiomeBuffers } from "./biome_field.ts";
import { BIOME_LIST } from "./biomes.ts";
import { get_water_flow, TILE, type GameMap } from "./maps.ts";
import { TILE_SIZE, type Camera } from "./world.ts";

export interface WaterOverlaySurface extends BiomeBuffers {
  width: number;
  height: number;
  tile_h: number;
}

interface WaterAnchor {
  x: number;
  y: number;
  flowX: number;
  flowY: number;
  sway: number;
  phase: number;
  variant: number;
}

interface ShoreBand {
  x: number;
  y: number;
  width: number;
  phase: number;
}

interface BridgeFleck {
  x: number;
  base_y: number;
  width: number;
  phase: number;
}

export interface WaterOverlayData {
  open_water_mask: Uint8Array;
  anchors: WaterAnchor[];
  north_bands: ShoreBand[];
  impact_shore: ShoreBand[];
  bridge_flecks: BridgeFleck[];
}

export const WATER_ANIM_FPS = 4;
const HIGHLIGHT_ALPHA = 0.22;
const TROUGH_ALPHA = 0.12;
const QUIET_FOAM_ALPHA = 0.14;
const IMPACT_FOAM_ALPHA = 0.3;
const ANCHOR_CELL_W = 38;
const ANCHOR_CELL_H = 30;

const WAVE_CYCLE_FRAMES = 16;
const QUIET_FOAM_FILL = `rgba(255, 255, 255, ${QUIET_FOAM_ALPHA})`;
const IMPACT_FOAM_FILL = `rgba(255, 255, 255, ${IMPACT_FOAM_ALPHA})`;

const overlay_cache = new WeakMap<WaterOverlaySurface, WaterOverlayData>();

interface LiquidGrid {
  water_mask: Uint8Array;
  biome_buf: Uint8Array;
  width: number;
  height: number;
}

function is_liquid_px(grid: LiquidGrid, x: number, y: number): boolean {
  const cx = Math.min(Math.max(x, 0), grid.width - 1);
  const cy = Math.min(Math.max(y, 0), grid.height - 1);
  const idx = cy * grid.width + cx;
  return grid.water_mask[idx] === 1 && Boolean(BIOME_LIST[grid.biome_buf[idx]].isLiquid);
}

function dist_to_dry(grid: LiquidGrid, x: number, y: number, dx: number, dy: number, max_d: number): number {
  for (let d = 1; d <= max_d; d += 1) {
    if (!is_liquid_px(grid, x + dx * d, y + dy * d)) {
      return d;
    }
  }
  return 0;
}

function build_open_water_mask(surface: WaterOverlaySurface): Uint8Array {
  const { width, height, water_mask, biome_buf } = surface;
  const grid: LiquidGrid = { water_mask, biome_buf, width, height };
  const open_mask = new Uint8Array(width * height);

  for (let y = 0; y < height; y += 1) {
    const row_off = y * width;
    for (let x = 0; x < width; x += 1) {
      const idx = row_off + x;
      if (water_mask[idx] !== 1 || !BIOME_LIST[biome_buf[idx]].isLiquid) continue;
      if (dist_to_dry(grid, x, y, 0, -1, 5) > 0) continue;
      if (dist_to_dry(grid, x, y, 0, 1, 4) > 0) continue;
      if (dist_to_dry(grid, x, y, -1, 0, 5) > 0) continue;
      if (dist_to_dry(grid, x, y, 1, 0, 5) > 0) continue;
      open_mask[idx] = 1;
    }
  }
  return open_mask;
}

function extract_anchors(map: GameMap, surface: WaterOverlaySurface, open_mask: Uint8Array): WaterAnchor[] {
  const { width, height, tile_h } = surface;
  const anchors: WaterAnchor[] = [];
  const cells_x = Math.floor(width / ANCHOR_CELL_W);
  const cells_y = Math.floor(height / ANCHOR_CELL_H);

  for (let cy = 0; cy < cells_y; cy += 1) {
    for (let cx = 0; cx < cells_x; cx += 1) {
      const jx = Math.floor(hash_pixel(cx, cy, 101) * (ANCHOR_CELL_W - 10));
      const jy = Math.floor(hash_pixel(cx, cy, 103) * (ANCHOR_CELL_H - 6));
      const x = cx * ANCHOR_CELL_W + jx;
      const y = cy * ANCHOR_CELL_H + jy;
      if (open_mask[y * width + x] !== 1) continue;

      const flow = get_water_flow(map, Math.floor(x / TILE_SIZE), Math.floor(y / tile_h));
      anchors.push({
        x,
        y,
        flowX: flow.flowX,
        flowY: flow.flowY,
        sway: flow.sway,
        phase: Math.floor(hash_pixel(x, y, 107) * WAVE_CYCLE_FRAMES),
        variant: hash_pixel(x, y, 109),
      });
    }
  }
  return anchors;
}

function extract_shore_bands(
  map: GameMap,
  surface: WaterOverlaySurface,
  open_mask: Uint8Array,
): { north_bands: ShoreBand[]; impact_shore: ShoreBand[] } {
  const { width, height, tile_h, water_mask, biome_buf } = surface;
  const grid: LiquidGrid = { water_mask, biome_buf, width, height };
  const north_bands: ShoreBand[] = [];
  const impact_shore: ShoreBand[] = [];

  for (let y = 0; y < height; y += 1) {
    const row_off = y * width;
    let x = 0;
    while (x < width) {
      if (open_mask[row_off + x] !== 1) {
        x += 1;
        continue;
      }

      if (dist_to_dry(grid, x, y, 0, -1, 8) === 8) {
        const band_w = 8 + Math.floor(hash_pixel(x, y, 149) * 7);
        north_bands.push({ x, y, width: band_w, phase: Math.floor(hash_pixel(x, y, 151) * 4) });
        x += band_w + 18 + Math.floor(hash_pixel(x, y, 157) * 11);
        continue;
      }

      if (dist_to_dry(grid, x, y, 0, 1, 5) === 5) {
        const flow = get_water_flow(map, Math.floor(x / TILE_SIZE), Math.floor(y / tile_h));
        if (flow.flowY > 0) {
          const ribbon_w = 4 + Math.floor(hash_pixel(x, y, 163) * 5);
          impact_shore.push({ x, y, width: ribbon_w, phase: Math.floor(hash_pixel(x, y, 167) * 4) });
          x += ribbon_w + 3 + Math.floor(hash_pixel(x, y, 173) * 3);
          continue;
        }
      }

      x += 1;
    }
  }
  return { north_bands, impact_shore };
}

function extract_bridge_flecks(map: GameMap, tile_h: number): BridgeFleck[] {
  const flecks: BridgeFleck[] = [];
  for (let r = 0; r < map.rows; r += 1) {
    for (let c = 0; c < map.cols; c += 1) {
      if (map.grid[r][c] !== TILE.BRIDGE) continue;
      const base_y = (r + 1) * tile_h;
      for (let i = 0; i < 3; i += 1) {
        const x = c * TILE_SIZE + 8 + Math.floor(hash_pixel(c * 7 + i, r, 131) * (TILE_SIZE - 18));
        flecks.push({
          x,
          base_y,
          width: 3 + Math.floor(hash_pixel(c * 13 + i, r, 139) * 4),
          phase: Math.floor(hash_pixel(x, base_y, 137) * 14),
        });
      }
    }
  }
  return flecks;
}

export function extract_water_overlay_data(map: GameMap, surface: WaterOverlaySurface): WaterOverlayData {
  const cached = overlay_cache.get(surface);
  if (cached) return cached;

  const open_water_mask = build_open_water_mask(surface);
  const anchors = extract_anchors(map, surface, open_water_mask);
  const { north_bands, impact_shore } = extract_shore_bands(map, surface, open_water_mask);
  const bridge_flecks = extract_bridge_flecks(map, surface.tile_h);

  const data: WaterOverlayData = { open_water_mask, anchors, north_bands, impact_shore, bridge_flecks };
  overlay_cache.set(surface, data);
  return data;
}

function get_viewport_bounds(surface: WaterOverlaySurface, camera: Camera | null): { min_x: number; max_x: number; min_y: number; max_y: number } {
  if (!camera) {
    return { min_x: 0, max_x: surface.width, min_y: 0, max_y: surface.height };
  }
  const half_w = camera.viewport_width / (2 * camera.zoom) + 16;
  const half_h = camera.viewport_height / (2 * camera.zoom) + 16;
  return {
    min_x: Math.floor(camera.x - half_w),
    max_x: Math.ceil(camera.x + half_w),
    min_y: Math.floor(camera.y - half_h),
    max_y: Math.ceil(camera.y + half_h),
  };
}

function draw_clipped_rect(
  context: CanvasRenderingContext2D,
  surface: WaterOverlaySurface,
  open_mask: Uint8Array,
  rect: { rx: number; ry: number; rw: number; rh: number },
): void {
  const { rx, ry, rw, rh } = rect;
  const { width, height, water_mask } = surface;
  for (let py = ry; py < ry + rh; py += 1) {
    if (py < 0 || py >= height) continue;
    const row_off = py * width;
    for (let px = rx; px < rx + rw; px += 1) {
      if (px < 0 || px >= width) continue;
      const idx = row_off + px;
      if (water_mask[idx] === 1 && open_mask[idx] === 1) {
        context.fillRect(px, py, 1, 1);
      }
    }
  }
}

function wave_alpha_scale(f: number): number {
  if (f <= 3) return (f + 1) / 4;
  if (f >= 12) return (16 - f) / 4;
  return 1;
}

export function draw_water_overlay(
  context: CanvasRenderingContext2D,
  map: GameMap,
  surface: WaterOverlaySurface,
  world_time: number,
  camera: Camera | null = null,
): void {
  const data = extract_water_overlay_data(map, surface);
  const tick = Math.floor(world_time * WATER_ANIM_FPS);
  const slow_tick = tick >> 1;
  const bounds = get_viewport_bounds(surface, camera);
  const { open_water_mask, anchors, north_bands, impact_shore, bridge_flecks } = data;

  // Layer A: Sparse, traveling 16-frame wave crests with soft alpha ramp
  for (const anchor of anchors) {
    if (anchor.x < bounds.min_x || anchor.x > bounds.max_x || anchor.y < bounds.min_y || anchor.y > bounds.max_y) {
      continue;
    }
    const f = (tick + anchor.phase) % WAVE_CYCLE_FRAMES;
    const scale = wave_alpha_scale(f);
    const speed = Math.hypot(anchor.flowX, anchor.flowY);
    const is_fast = speed >= 0.75;

    const dx = Math.round(anchor.flowX * (is_fast ? f * 1.25 : f));
    const dy = Math.round(anchor.flowY * (is_fast ? f * 1.25 : f));
    const sway_x = anchor.sway > 0 ? (((f >> 1) & 1) === 0 ? 1 : -1) : 0;
    const rx = anchor.x + dx + sway_x;
    const ry = anchor.y + dy;
    const rw = is_fast ? 5 + Math.floor(anchor.variant * 4) : 7 + Math.floor(anchor.variant * 4);
    const mid_x = rx + Math.floor((rw - 2) / 2);

    context.fillStyle = `rgba(255, 255, 255, ${(HIGHLIGHT_ALPHA * scale).toFixed(3)})`;
    draw_clipped_rect(context, surface, open_water_mask, { rx, ry, rw, rh: 1 });
    draw_clipped_rect(context, surface, open_water_mask, { rx: mid_x, ry: ry - 1, rw: 2, rh: 1 });

    context.fillStyle = `rgba(0, 0, 0, ${(TROUGH_ALPHA * scale).toFixed(3)})`;
    draw_clipped_rect(context, surface, open_water_mask, { rx, ry: ry + 1, rw, rh: 1 });
  }

  // Layer B: Quiet, lazy north bank bands at half speed (~2 FPS)
  context.fillStyle = QUIET_FOAM_FILL;
  for (const band of north_bands) {
    if (band.x < bounds.min_x || band.x > bounds.max_x || band.y < bounds.min_y || band.y > bounds.max_y) {
      continue;
    }
    const bob = ((slow_tick + band.phase) & 1) === 0 ? 1 : 0;
    draw_clipped_rect(context, surface, open_water_mask, { rx: band.x, ry: band.y + bob, rw: band.width, rh: 1 });
  }

  // Layer C: Impact foam ribbons (upstream land hits) & bridge-exit current plume
  context.fillStyle = IMPACT_FOAM_FILL;
  for (const ribbon of impact_shore) {
    if (ribbon.x < bounds.min_x || ribbon.x > bounds.max_x || ribbon.y < bounds.min_y || ribbon.y > bounds.max_y) {
      continue;
    }
    const shift = ((slow_tick + ribbon.phase) & 1) === 0 ? 1 : 0;
    draw_clipped_rect(context, surface, open_water_mask, {
      rx: ribbon.x + shift,
      ry: ribbon.y - (shift === 0 ? 1 : 0),
      rw: ribbon.width,
      rh: 1,
    });
  }

  for (const fleck of bridge_flecks) {
    if (fleck.x < bounds.min_x || fleck.x > bounds.max_x || fleck.base_y < bounds.min_y - 14 || fleck.base_y > bounds.max_y) {
      continue;
    }
    const step = (tick + fleck.phase) % 14;
    const scale = step <= 2 ? (step + 1) / 3 : step >= 10 ? (14 - step) / 4 : 1;
    context.fillStyle = `rgba(255, 255, 255, ${(IMPACT_FOAM_ALPHA * scale).toFixed(3)})`;
    draw_clipped_rect(context, surface, open_water_mask, {
      rx: fleck.x,
      ry: fleck.base_y + 1 + step,
      rw: fleck.width,
      rh: 1,
    });
  }
}
