import { TILE } from "./maps.js";
import { PROJECTION_Y, TILE_SIZE } from "./world.js";

export const WORLD_SEED = 0x517cc1b7;
export const WARP_SNAP_PX = 4;
export const BANK_JOG_PX = 4;
const BRIDGE_LOCK_PAD_PX = 8;
const CORNER_DEAD_ZONE_PX = 16;
const BORDER_DEAD_ZONE_PX = 16;
const MIN_JOG_RUN_PX = 18;

// Data-driven low-contrast base weave patterns (staggered horizontal micro-clusters).
const WEAVES = {
  grass_weave: { cell_w: 12, cell_h: 4, bar_w: 4, bar_h: 1, density: 0.45 },
  dirt_grain: { cell_w: 10, cell_h: 4, bar_w: 3, bar_h: 1, density: 0.42 },
  forest_floor: { cell_w: 12, cell_h: 5, bar_w: 4, bar_h: 2, density: 0.48 },
};

// Declarative biome definitions: add a new biome (sand, snow, stone) purely as data.
export const BIOMES = {
  dirt: {
    id: 0,
    priority: 1,
    isLiquid: false,
    supports_foliage: false,
    palette: ["#6b4931", "#966d46", "#a87e52", "#bd9566"], // shadow, base, mid, highlight
    weave_type: "dirt_grain",
    weave_color: "#8a633f",
    motifs: ["dirt_grain", "pebble_small", "pebble_wide"],
    motif_density: 0.22,
    border_style: "crisp",
  },
  meadow: {
    id: 1,
    priority: 2,
    isLiquid: false,
    supports_foliage: true,
    palette: ["#2d6a3b", "#4b8e3d", "#589e42", "#7ab84d"],
    weave_type: "grass_weave",
    weave_color: "#458539",
    motifs: ["grass_wide", "grass_small", "grass_pocket"],
    motif_density: 0.26,
    border_style: "overhang",
  },
  forest: {
    id: 2,
    priority: 3,
    isLiquid: false,
    supports_foliage: true,
    palette: ["#1d472c", "#2e6132", "#3b7438", "#508c41"],
    weave_type: "forest_floor",
    weave_color: "#29582e",
    motifs: ["pine_needles", "twig", "moss_pad"],
    motif_density: 0.3,
    border_style: "soft",
  },
  water_deep: {
    id: 3,
    priority: 0,
    is_water: true,
    isLiquid: true,
    supports_foliage: false,
    palette: ["#154b75", "#1f6aa0", "#2779b5", "#358dc9"],
    weave_type: null,
    weave_color: "#1b5f90",
    motifs: [],
    motif_density: 0,
    border_style: "soft",
  },
  water_shallow: {
    id: 4,
    priority: 0,
    is_water: true,
    isLiquid: true,
    supports_foliage: false,
    palette: ["#1e6294", "#2a7eb8", "#3991cc", "#51a8de"],
    weave_type: null,
    weave_color: "#2572a8",
    motifs: [],
    motif_density: 0,
    border_style: "soft",
  },
};

export const BIOME_LIST = Object.values(BIOMES).sort((a, b) => a.id - b.id);
const BIOME_COUNT = BIOME_LIST.length;

// Stamp roles: 0=skip, 1=biome shadow, 2=biome mid, 3=biome highlight,
// 4=muted gray pebble body, 5=muted gray pebble top, 6=twig/needle dark, 7=needle ochre.
const STAMPS = {
  grass_wide: ["020020", "232032", "011110"],
  grass_small: ["02020", "23232", "01110"],
  grass_pocket: ["002020", "023232", "011110"],
  dirt_grain: ["03330", "11110"],
  pebble_small: ["540", "111"],
  pebble_wide: ["0540", "1111"],
  pine_needles: ["60706", "01670"],
  twig: ["66060", "01660"],
  moss_pad: ["022200", "223220", "011110"],
};

// Flat-bottomed pixel turf-patch masks used to interlock soft biome seams.
const SEAM_PATCHES = [
  ["00111100", "01111110", "11111111"],
  ["0111000", "1111110", "0111111"],
];

const CELL_W = 10;
const CELL_H = 7;
const WARP_FREQ = 0.045;
const WARP_AMP = 5;
const MACRO_FREQ = 0.012;
const SOFT_DITHER_MARGIN = 0.14;
const SEAM_PATCH_MARGIN = 0.28;

const ground_cache = new Map();

function parse_hex_rgb(hex) {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

const PALETTE_RGB = BIOME_LIST.map((biome) => biome.palette.map(parse_hex_rgb));
const WEAVE_RGB = BIOME_LIST.map((biome) => parse_hex_rgb(biome.weave_color));
const EXTRA_ROLES = {
  4: parse_hex_rgb("#646b73"), // muted pebble body
  5: parse_hex_rgb("#8b9299"), // muted pebble top (no pure white)
  6: parse_hex_rgb("#6b5034"), // twig / dark pine needle
  7: parse_hex_rgb("#8c6d46"), // ochre pine needle highlight
};

const BANK_WALL_RGB = parse_hex_rgb("#5c4a2e");
const BANK_WALL_DARK_RGB = parse_hex_rgb("#473822");
const BANK_WALL_LIP_RGB = parse_hex_rgb("#6e5938");

export function hash_pixel(wx, wy, salt = 0) {
  let h = (WORLD_SEED ^ Math.imul(wx | 0, 0x27d4eb2d) ^ Math.imul(wy | 0, 0x165667b1) ^ Math.imul(salt | 0, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 0x100000000;
}

export function value_noise_2d(x, y, salt = 0) {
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

function fbm2(x, y, salt = 0) {
  return value_noise_2d(x, y, salt) * 0.65 + value_noise_2d(x * 2.03 + 19.7, y * 2.03 + 47.3, salt + 1) * 0.35;
}

function snap_px(val, step = WARP_SNAP_PX) {
  return Math.floor(val / step) * step;
}

export function is_water_tile(map, col, row) {
  const c = Math.min(Math.max(col, 0), map.cols - 1);
  const r = Math.min(Math.max(row, 0), map.rows - 1);
  const t = map.grid[r][c];
  return t === TILE.WATER || t === TILE.SHALLOW_WATER || t === TILE.BRIDGE || t === TILE.STEPPING_STONE;
}

function sample_tile_water(map, col, row) {
  const c = Math.min(Math.max(col, 0), map.cols - 1);
  const r = Math.min(Math.max(row, 0), map.rows - 1);
  const t = map.grid[r][c];
  if (t === TILE.WATER || t === TILE.BRIDGE) return BIOMES.water_deep.id;
  if (t === TILE.SHALLOW_WATER || t === TILE.STEPPING_STONE) return BIOMES.water_shallow.id;
  return -1;
}

function sample_tile_biome(map, col, row) {
  const c = Math.min(Math.max(col, 0), map.cols - 1);
  const r = Math.min(Math.max(row, 0), map.rows - 1);
  const t = map.grid[r][c];
  if (is_water_tile(map, c, r)) return -1;
  if (t === TILE.PATH) return BIOMES.dirt.id;
  if (t === TILE.FOREST) return BIOMES.forest.id;
  return BIOMES.meadow.id;
}

function find_nearest_land_biome(map, col, row) {
  const candidates = [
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

function build_slab_ids(length, salt) {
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

function suppress_short_runs(arr, min_len) {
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

function build_corner_grid(map) {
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

function build_bridge_lock_y(map, height, tile_h) {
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

function build_vertical_edge_jogs(map, height, tile_h, shared) {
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

function build_horizontal_edge_jogs(map, width, height, tile_h, shared) {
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

function build_water_mask(map, width, height, tile_h) {
  const water_mask = new Uint8Array(width * height);
  const shared = {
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

function cleanup_isolated_pixels(biome_buf, width, height) {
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

export function build_biome_buffer(map, tile_h) {
  const width = map.cols * TILE_SIZE;
  const height = map.rows * tile_h;
  const water_mask = build_water_mask(map, width, height, tile_h);
  const biome_buf = new Uint8Array(width * height);
  const second_buf = new Uint8Array(width * height);
  const margin_buf = new Float32Array(width * height);
  const weights = new Float32Array(BIOME_COUNT);

  for (let y = 0; y < height; y += 1) {
    const qy = snap_px(y);
    const tile_r = Math.floor(y / tile_h);
    const row_off = y * width;
    for (let x = 0; x < width; x += 1) {
      const idx = row_off + x;
      const qx = snap_px(x);
      const tile_c = Math.floor(x / TILE_SIZE);
      const is_water_px = water_mask[idx] === 1;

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
      const corners = [
        [x0, y0, (1 - sx) * (1 - sy)],
        [x0 + 1, y0, sx * (1 - sy)],
        [x0, y0 + 1, (1 - sx) * sy],
        [x0 + 1, y0 + 1, sx * sy],
      ];
      if (is_water_px) {
        for (const [cx, cy, w] of corners) {
          const water_id = sample_tile_water(map, cx, cy);
          if (water_id !== -1) {
            weights[water_id] += w;
            total_w += w;
          }
        }
      } else {
        for (const [cx, cy, w] of corners) {
          const land_id = sample_tile_biome(map, cx, cy);
          if (land_id !== -1) {
            weights[land_id] += w;
            total_w += w;
          }
        }
      }

      if (total_w === 0) {
        const fallback_id = is_water_px
          ? sample_tile_water(map, tile_c, tile_r) !== -1
            ? sample_tile_water(map, tile_c, tile_r)
            : BIOMES.water_shallow.id
          : find_nearest_land_biome(map, tile_c, tile_r);
        biome_buf[idx] = fallback_id;
        second_buf[idx] = fallback_id;
        margin_buf[idx] = 1;
        continue;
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

      biome_buf[idx] = best_id;
      second_buf[idx] = sec_id;
      margin_buf[idx] = (best_w - Math.max(0, sec_w)) / total_w;
    }
  }

  cleanup_isolated_pixels(biome_buf, width, height);
  return { biome_buf, second_buf, margin_buf, water_mask };
}

function write_pixel(data, idx, rgb) {
  const off = idx * 4;
  data[off] = rgb[0];
  data[off + 1] = rgb[1];
  data[off + 2] = rgb[2];
  data[off + 3] = 255;
}

function sample_base_weave(biome, x, y, margin) {
  const id = biome.id;
  const weave = WEAVES[biome.weave_type];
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

function render_base_weave_and_seams(data, buffers, width, height) {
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

function is_water_pixel(water_mask, width, height, x, y) {
  const cx = Math.min(Math.max(x, 0), width - 1);
  const cy = Math.min(Math.max(y, 0), height - 1);
  return water_mask[cy * width + cx] === 1;
}

function land_distance(mask_grid, x, y, step_x, step_y, max_dist) {
  const { water_mask, width, height } = mask_grid;
  for (let d = 1; d <= max_dist; d += 1) {
    if (!is_water_pixel(water_mask, width, height, x + step_x * d, y + step_y * d)) {
      return d;
    }
  }
  return 0;
}

function render_water_banks(data, buffers, width, height) {
  const { biome_buf, water_mask } = buffers;
  const mask_grid = { water_mask, width, height };
  for (let y = 0; y < height; y += 1) {
    const row_off = y * width;
    for (let x = 0; x < width; x += 1) {
      const idx = row_off + x;
      if (water_mask[idx] !== 1) continue;

      const water_shadow = PALETTE_RGB[biome_buf[idx]][0];
      let wall_color = null;
      let shadow_color = null;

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

function stamp_seam_patches(data, buffers, width, height) {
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

function blit_stamp(data, biome_buf, dims, stamp_info) {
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

function stamp_noise_driven_clusters(data, buffers, width, height) {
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

      let density;
      let is_shaded;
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

export function get_ground_surface(map) {
  const cached = ground_cache.get(map.id);
  if (cached) return cached;

  const tile_h = Math.round(TILE_SIZE * PROJECTION_Y);
  const width = map.cols * TILE_SIZE;
  const height = map.rows * tile_h;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d");
  const image_data = context.createImageData(width, height);
  const buffers = build_biome_buffer(map, tile_h);

  render_base_weave_and_seams(image_data.data, buffers, width, height);
  render_water_banks(image_data.data, buffers, width, height);
  stamp_seam_patches(image_data.data, buffers, width, height);
  stamp_noise_driven_clusters(image_data.data, buffers, width, height);

  context.putImageData(image_data, 0, 0);
  const surface = {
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

export function get_ground_canvas(map) {
  return get_ground_surface(map).canvas;
}

export function clear_ground_cache() {
  ground_cache.clear();
}
