import { BIOMES, BIOME_LIST } from "./biomes.ts";
import { TILE, type GameMap } from "./maps.ts";
import { TILE_SIZE } from "./world.ts";

export interface BiomeBuffers {
  biome_buf: Uint8Array;
  second_buf: Uint8Array;
  margin_buf: Float32Array;
  water_mask: Uint8Array;
}

const WORLD_SEED = 0x517cc1b7;
const WARP_SNAP_PX = 4;
const BANK_JOG_PX = 4;
const BRIDGE_LOCK_PAD_PX = 8;
const CORNER_DEAD_ZONE_PX = 16;
const BORDER_DEAD_ZONE_PX = 16;
const MIN_JOG_RUN_PX = 18;
const BIOME_COUNT = BIOME_LIST.length;
const WARP_FREQ = 0.045;
const WARP_AMP = 5;

export function hash_pixel(wx: number, wy: number, salt = 0): number {
  let h = (WORLD_SEED ^ Math.imul(wx | 0, 0x27d4eb2d) ^ Math.imul(wy | 0, 0x165667b1) ^ Math.imul(salt | 0, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 0x100000000;
}

export function value_noise_2d(x: number, y: number, salt = 0): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  const n00 = hash_pixel(x0, y0, salt);
  const n10 = hash_pixel(x0 + 1, y0, salt);
  const n01 = hash_pixel(x0, y0 + 1, salt);
  const n11 = hash_pixel(x0 + 1, y0 + 1, salt);

  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return (nx0 + (nx1 - nx0) * sy) * 2 - 1;
}

export function fbm2(x: number, y: number, salt = 0): number {
  return value_noise_2d(x, y, salt) * 0.65 + value_noise_2d(x * 2.03 + 19.7, y * 2.03 + 47.3, salt + 1) * 0.35;
}

function snap_px(val: number, step = WARP_SNAP_PX): number {
  return Math.floor(val / step) * step;
}

export function is_water_tile(map: Pick<GameMap, "cols" | "rows" | "grid">, col: number, row: number): boolean {
  const c = Math.min(Math.max(col, 0), map.cols - 1);
  const r = Math.min(Math.max(row, 0), map.rows - 1);
  const t = map.grid[r][c];
  return t === TILE.WATER || t === TILE.SHALLOW_WATER || t === TILE.BRIDGE || t === TILE.STEPPING_STONE;
}

function sample_tile_water(map: GameMap, col: number, row: number): number {
  const c = Math.min(Math.max(col, 0), map.cols - 1);
  const r = Math.min(Math.max(row, 0), map.rows - 1);
  const t = map.grid[r][c];
  if (t === TILE.WATER || t === TILE.BRIDGE) return BIOMES.water_deep.id;
  if (t === TILE.SHALLOW_WATER || t === TILE.STEPPING_STONE) return BIOMES.water_shallow.id;
  return -1;
}

function sample_tile_biome(map: GameMap, col: number, row: number): number {
  const c = Math.min(Math.max(col, 0), map.cols - 1);
  const r = Math.min(Math.max(row, 0), map.rows - 1);
  const t = map.grid[r][c];
  if (is_water_tile(map, c, r)) return -1;
  if (t === TILE.PATH) return BIOMES.dirt.id;
  if (t === TILE.FOREST) return BIOMES.forest.id;
  return BIOMES.meadow.id;
}

function find_nearest_land_biome(map: GameMap, col: number, row: number): number {
  const candidates: Array<[number, number]> = [
    [col, row],
    [col - 1, row],
    [col + 1, row],
    [col, row - 1],
    [col, row + 1],
  ];
  for (const [cx, cy] of candidates) {
    const id = sample_tile_biome(map, cx, cy);
    if (id !== -1) return id;
  }
  return BIOMES.meadow.id;
}

function build_slab_ids(length: number, salt: number): Int32Array {
  const slabs = new Int32Array(length);
  let pos = 0;
  let slab_id = 0;
  while (pos < length) {
    const slab_size = 40 + Math.floor(hash_pixel(slab_id, 0, salt) * 17);
    const end = Math.min(pos + slab_size, length);
    for (let i = pos; i < end; i += 1) {
      slabs[i] = slab_id;
    }
    pos = end;
    slab_id += 1;
  }
  return slabs;
}

function suppress_short_runs(arr: Int8Array, min_len: number): void {
  let i = 0;
  while (i < arr.length) {
    const val = arr[i];
    if (val === 0) {
      i += 1;
      continue;
    }
    let end = i + 1;
    while (end < arr.length && arr[end] === val) {
      end += 1;
    }
    if (end - i < min_len) {
      for (let k = i; k < end; k += 1) {
        arr[k] = 0;
      }
    }
    i = end;
  }
}

function build_corner_grid(map: GameMap): Uint8Array {
  const stride = map.cols + 1;
  const corners = new Uint8Array(stride * (map.rows + 1));
  for (let vy = 0; vy <= map.rows; vy += 1) {
    for (let vx = 0; vx <= map.cols; vx += 1) {
      const w00 = is_water_tile(map, vx - 1, vy - 1) ? 1 : 0;
      const w10 = is_water_tile(map, vx, vy - 1) ? 1 : 0;
      const w01 = is_water_tile(map, vx - 1, vy) ? 1 : 0;
      const w11 = is_water_tile(map, vx, vy) ? 1 : 0;
      const count = w00 + w10 + w01 + w11;
      if (count === 1 || count === 3 || (count === 2 && w00 === w11)) {
        corners[vy * stride + vx] = 1;
      }
    }
  }
  return corners;
}

function build_bridge_lock_y(map: GameMap, height: number, tile_h: number): Uint8Array {
  const locked = new Uint8Array(height);
  for (let r = 0; r < map.rows; r += 1) {
    if (!map.grid[r].includes(TILE.BRIDGE)) continue;
    const start_y = Math.max(0, r * tile_h - BRIDGE_LOCK_PAD_PX);
    const end_y = Math.min(height, (r + 1) * tile_h + BRIDGE_LOCK_PAD_PX);
    for (let y = start_y; y < end_y; y += 1) {
      locked[y] = 1;
    }
  }
  return locked;
}

interface JogShared {
  y_slabs: Int32Array;
  x_slabs: Int32Array;
  bridge_lock_y: Uint8Array;
  corner_grid: Uint8Array;
}

function build_vertical_edge_jogs(map: GameMap, height: number, tile_h: number, shared: JogShared): Int8Array {
  const { y_slabs, bridge_lock_y, corner_grid } = shared;
  const stride = map.cols + 1;
  const map_w = map.cols * TILE_SIZE;
  const v_jogs = new Int8Array(stride * height);

  for (let vx = 1; vx < map.cols; vx += 1) {
    const edge_x = vx * TILE_SIZE;
    if (edge_x < BORDER_DEAD_ZONE_PX || edge_x >= map_w - BORDER_DEAD_ZONE_PX) continue;

    const y_phase = Math.floor(hash_pixel(vx, 0, 89) * 48);
    const slice = new Int8Array(height);

    for (let y = BORDER_DEAD_ZONE_PX; y < height - BORDER_DEAD_ZONE_PX; y += 1) {
      if (bridge_lock_y[y] === 1) continue;
      const tr = Math.floor(y / tile_h);
      if (is_water_tile(map, vx - 1, tr) === is_water_tile(map, vx, tr)) continue;

      const vy = Math.round(y / tile_h);
      if (Math.abs(y - vy * tile_h) < CORNER_DEAD_ZONE_PX && corner_grid[vy * stride + vx] === 1) continue;

      const hx = hash_pixel(vx, y_slabs[y + y_phase], 79);
      slice[y] = hx < 0.2 ? -BANK_JOG_PX : hx > 0.8 ? BANK_JOG_PX : 0;
    }

    suppress_short_runs(slice, MIN_JOG_RUN_PX);
    v_jogs.set(slice, vx * height);
  }

  return v_jogs;
}

function build_horizontal_edge_jogs(map: GameMap, width: number, height: number, tile_h: number, shared: JogShared): Int8Array {
  const { x_slabs, bridge_lock_y, corner_grid } = shared;
  const stride = map.cols + 1;
  const h_jogs = new Int8Array((map.rows + 1) * width);

  for (let vy = 1; vy < map.rows; vy += 1) {
    const edge_y = vy * tile_h;
    if (edge_y < BORDER_DEAD_ZONE_PX || edge_y >= height - BORDER_DEAD_ZONE_PX) continue;
    if (bridge_lock_y[edge_y] === 1) continue;

    const x_phase = Math.floor(hash_pixel(0, vy, 97) * 48);
    const slice = new Int8Array(width);

    for (let x = BORDER_DEAD_ZONE_PX; x < width - BORDER_DEAD_ZONE_PX; x += 1) {
      const tc = Math.floor(x / TILE_SIZE);
      if (is_water_tile(map, tc, vy - 1) === is_water_tile(map, tc, vy)) continue;

      const vx = Math.round(x / TILE_SIZE);
      if (Math.abs(x - vx * TILE_SIZE) < CORNER_DEAD_ZONE_PX && corner_grid[vy * stride + vx] === 1) continue;

      const hy = hash_pixel(x_slabs[x + x_phase], vy, 83);
      slice[x] = hy < 0.2 ? -BANK_JOG_PX : hy > 0.8 ? BANK_JOG_PX : 0;
    }

    suppress_short_runs(slice, MIN_JOG_RUN_PX);
    h_jogs.set(slice, vy * width);
  }

  return h_jogs;
}

function build_water_mask(map: GameMap, width: number, height: number, tile_h: number): Uint8Array {
  const water_mask = new Uint8Array(width * height);
  const shared: JogShared = {
    y_slabs: build_slab_ids(height + 64, 71),
    x_slabs: build_slab_ids(width + 64, 73),
    bridge_lock_y: build_bridge_lock_y(map, height, tile_h),
    corner_grid: build_corner_grid(map),
  };
  const v_jogs = build_vertical_edge_jogs(map, height, tile_h, shared);
  const h_jogs = build_horizontal_edge_jogs(map, width, height, tile_h, shared);

  for (let y = 0; y < height; y += 1) {
    const row_off = y * width;
    const vy = Math.round(y / tile_h);
    const near_h = vy > 0 && vy < map.rows && Math.abs(y - vy * tile_h) <= BANK_JOG_PX;
    const h_off = vy * width;

    for (let x = 0; x < width; x += 1) {
      let dx = 0;
      let dy = 0;
      const vx = Math.round(x / TILE_SIZE);
      if (vx > 0 && vx < map.cols && Math.abs(x - vx * TILE_SIZE) <= BANK_JOG_PX) {
        dx = v_jogs[vx * height + y];
      }
      if (dx === 0 && near_h) {
        dy = h_jogs[h_off + x];
      }
      const col = Math.floor((x + dx) / TILE_SIZE);
      const row = Math.floor((y + dy) / tile_h);
      water_mask[row_off + x] = is_water_tile(map, col, row) ? 1 : 0;
    }
  }
  return water_mask;
}

function cleanup_isolated_pixels(biome_buf: Uint8Array, width: number, height: number): void {
  for (let y = 1; y < height - 1; y += 1) {
    const row_off = y * width;
    for (let x = 1; x < width - 1; x += 1) {
      const idx = row_off + x;
      const cur = biome_buf[idx];
      const n = biome_buf[idx - width];
      if (
        n !== cur &&
        Boolean(BIOME_LIST[n].is_water) === Boolean(BIOME_LIST[cur].is_water) &&
        n === biome_buf[idx + width] &&
        n === biome_buf[idx - 1] &&
        n === biome_buf[idx + 1]
      ) {
        biome_buf[idx] = n;
      }
    }
  }
}

function resolve_pixel_biome(
  map: GameMap,
  x: number,
  y: number,
  tile_h: number,
  is_water_px: boolean,
  weights: Float32Array,
): { best_id: number; sec_id: number; margin: number } {
  const qx = snap_px(x);
  const qy = snap_px(y);
  const tile_c = Math.floor(x / TILE_SIZE);
  const tile_r = Math.floor(y / tile_h);

  const wx = snap_px(x + Math.round(value_noise_2d(qx * WARP_FREQ, qy * WARP_FREQ, 11) * WARP_AMP));
  const wy = snap_px(y + Math.round(value_noise_2d(qx * WARP_FREQ + 137.5, qy * WARP_FREQ + 291.3, 13) * WARP_AMP));

  const gx = wx / TILE_SIZE - 0.5;
  const gy = wy / tile_h - 0.5;
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const fx = gx - x0;
  const fy = gy - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  weights.fill(0);
  let total_w = 0;
  const corners: Array<[number, number, number]> = [
    [x0, y0, (1 - sx) * (1 - sy)],
    [x0 + 1, y0, sx * (1 - sy)],
    [x0, y0 + 1, (1 - sx) * sy],
    [x0 + 1, y0 + 1, sx * sy],
  ];
  const sample = is_water_px ? sample_tile_water : sample_tile_biome;
  for (const [cx, cy, w] of corners) {
    const id = sample(map, cx, cy);
    if (id !== -1) {
      weights[id] += w;
      total_w += w;
    }
  }

  if (total_w === 0) {
    const fallback_id = is_water_px
      ? sample_tile_water(map, tile_c, tile_r) !== -1
        ? sample_tile_water(map, tile_c, tile_r)
        : BIOMES.water_shallow.id
      : find_nearest_land_biome(map, tile_c, tile_r);
    return { best_id: fallback_id, sec_id: fallback_id, margin: 1 };
  }

  let best_id = 0;
  let best_w = -1;
  let sec_id = 0;
  let sec_w = -1;
  for (let b = 0; b < BIOME_COUNT; b += 1) {
    if (weights[b] > best_w) {
      sec_id = best_id;
      sec_w = best_w;
      best_w = weights[b];
      best_id = b;
    } else if (weights[b] > sec_w) {
      sec_w = weights[b];
      sec_id = b;
    }
  }
  return { best_id, sec_id, margin: (best_w - Math.max(0, sec_w)) / total_w };
}

export function build_biome_buffer(map: GameMap, tile_h: number): BiomeBuffers {
  const width = map.cols * TILE_SIZE;
  const height = map.rows * tile_h;
  const water_mask = build_water_mask(map, width, height, tile_h);
  const biome_buf = new Uint8Array(width * height);
  const second_buf = new Uint8Array(width * height);
  const margin_buf = new Float32Array(width * height);
  const weights = new Float32Array(BIOME_COUNT);

  for (let y = 0; y < height; y += 1) {
    const row_off = y * width;
    for (let x = 0; x < width; x += 1) {
      const idx = row_off + x;
      const result = resolve_pixel_biome(map, x, y, tile_h, water_mask[idx] === 1, weights);
      biome_buf[idx] = result.best_id;
      second_buf[idx] = result.sec_id;
      margin_buf[idx] = result.margin;
    }
  }

  cleanup_isolated_pixels(biome_buf, width, height);
  return { biome_buf, second_buf, margin_buf, water_mask };
}
