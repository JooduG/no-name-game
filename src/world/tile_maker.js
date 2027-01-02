import { TILE } from "./maps.js";
import { PROJECTION_Y, TILE_SIZE } from "./world.js";

export const WORLD_SEED = 0x517cc1b7;

// Declarative surface palettes: paired [hex_color, weight] tuples (weights sum to 100)
// plus cluster_blend (0..1 chance a pixel shares its 2x2 cell roll for organic clusters).
export const SURFACES = {
  meadow: {
    cluster_blend: 0.32,
    stops: [
      ["#4f9b3d", 60], // base green
      ["#3e8234", 20], // darker green
      ["#66b54c", 12], // lighter green
      ["#2d6b38", 5], // deep shade
      ["#8ec957", 3], // yellow-green accent
    ],
  },
  forest: {
    cluster_blend: 0.35,
    stops: [
      ["#2d6b38", 55], // deep shade
      ["#3e8234", 25], // darker green
      ["#4f9b3d", 12], // base green
      ["#66b54c", 5], // lighter green
      ["#8ec957", 3], // yellow-green accent
    ],
  },
  dirt_path: {
    cluster_blend: 0.28,
    stops: [
      ["#b07f4a", 60], // base dirt
      ["#8f6438", 20], // darker earth
      ["#c99a62", 12], // lighter sand
      ["#7a5330", 5], // deep edge
      ["#d8b27c", 3], // pebble highlight
    ],
  },
};

const GRASS_TRANSITION_WIDTH = 14;
const PATH_PAD_X = 8;
const PATH_PAD_Y = 6;
const PATH_EDGE_BAND = 6;

const parsed_cache = new Map();
const ground_cache = new Map();

function parse_hex_rgb(hex) {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function get_parsed_surface(surface) {
  let entry = parsed_cache.get(surface);
  if (entry) return entry;

  let cumulative = 0;
  const stops = surface.stops.map(([hex, weight]) => {
    cumulative += weight;
    return { rgb: parse_hex_rgb(hex), threshold: cumulative };
  });
  entry = { stops, total: cumulative };
  parsed_cache.set(surface, entry);
  return entry;
}

export function hash_pixel(wx, wy, salt = 0) {
  let h = (WORLD_SEED ^ Math.imul(wx | 0, 0x27d4eb2d) ^ Math.imul(wy | 0, 0x165667b1) ^ Math.imul(salt | 0, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 0x100000000;
}

export function pick_surface_color(surface, wx, wy) {
  const parsed = get_parsed_surface(surface);
  const use_cluster = hash_pixel(wx, wy, 1) < (surface.cluster_blend ?? 0);
  const sx = use_cluster ? wx >> 1 : wx;
  const sy = use_cluster ? wy >> 1 : wy;
  const roll = hash_pixel(sx, sy, 2) * parsed.total;

  for (const stop of parsed.stops) {
    if (roll < stop.threshold) return stop.rgb;
  }
  return parsed.stops[parsed.stops.length - 1].rgb;
}

function tile_at(map, c, r) {
  if (r < 0 || r >= map.rows || c < 0 || c >= map.cols) return -1;
  return map.grid[r][c];
}

function is_path_like(map, c, r) {
  const t = tile_at(map, c, r);
  return t === TILE.PATH || t === TILE.BRIDGE;
}

function pick_grass_pixel(map, cell, wx, wy) {
  const { c, r, lx, ly, tile_h } = cell;
  const is_forest = map.grid[r][c] === TILE.FOREST;
  const opposite = is_forest ? TILE.GRASS : TILE.FOREST;
  let min_dist = GRASS_TRANSITION_WIDTH;

  if (tile_at(map, c - 1, r) === opposite && lx < min_dist) min_dist = lx;
  if (tile_at(map, c + 1, r) === opposite && TILE_SIZE - 1 - lx < min_dist) min_dist = TILE_SIZE - 1 - lx;
  if (tile_at(map, c, r - 1) === opposite && ly < min_dist) min_dist = ly;
  if (tile_at(map, c, r + 1) === opposite && tile_h - 1 - ly < min_dist) min_dist = tile_h - 1 - ly;

  const swap_chance = min_dist < GRASS_TRANSITION_WIDTH ? 0.5 * (1 - min_dist / GRASS_TRANSITION_WIDTH) : 0;
  const use_opposite = swap_chance > 0 && hash_pixel(wx, wy, 3) < swap_chance;
  const surface = use_opposite ? (is_forest ? SURFACES.meadow : SURFACES.forest) : is_forest ? SURFACES.forest : SURFACES.meadow;
  return pick_surface_color(surface, wx, wy);
}

function pick_path_pixel(map, cell, wx, wy) {
  const { c, r, lx, ly, tile_h } = cell;
  const left = is_path_like(map, c - 1, r) ? 0 : PATH_PAD_X;
  const right = is_path_like(map, c + 1, r) ? TILE_SIZE - 1 : TILE_SIZE - 1 - PATH_PAD_X;
  const top = is_path_like(map, c, r - 1) ? 0 : PATH_PAD_Y;
  const bottom = is_path_like(map, c, r + 1) ? tile_h - 1 : tile_h - 1 - PATH_PAD_Y;

  const d_left = left > 0 ? lx - left : PATH_EDGE_BAND;
  const d_right = right < TILE_SIZE - 1 ? right - lx : PATH_EDGE_BAND;
  const d_top = top > 0 ? ly - top : PATH_EDGE_BAND;
  const d_bottom = bottom < tile_h - 1 ? bottom - ly : PATH_EDGE_BAND;
  const edge_dist = Math.min(d_left, d_right, d_top, d_bottom);

  if (edge_dist < -1) {
    return pick_surface_color(SURFACES.meadow, wx, wy);
  }
  if (edge_dist < PATH_EDGE_BAND) {
    const keep_dirt = (edge_dist + 2) / (PATH_EDGE_BAND + 2);
    if (hash_pixel(wx, wy, 4) > keep_dirt) {
      return pick_surface_color(SURFACES.meadow, wx, wy);
    }
  }
  return pick_surface_color(SURFACES.dirt_path, wx, wy);
}

export function get_ground_canvas(map) {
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
  const data = image_data.data;

  for (let wy = 0; wy < height; wy += 1) {
    const r = Math.floor(wy / tile_h);
    const ly = wy - r * tile_h;
    for (let wx = 0; wx < width; wx += 1) {
      const c = Math.floor(wx / TILE_SIZE);
      const t = map.grid[r][c];
      let rgb = null;

      if (t === TILE.GRASS || t === TILE.FOREST) {
        rgb = pick_grass_pixel(map, { c, r, lx: wx - c * TILE_SIZE, ly, tile_h }, wx, wy);
      } else if (t === TILE.PATH) {
        rgb = pick_path_pixel(map, { c, r, lx: wx - c * TILE_SIZE, ly, tile_h }, wx, wy);
      }
      if (!rgb) continue;

      const idx = (wy * width + wx) * 4;
      data[idx] = rgb[0];
      data[idx + 1] = rgb[1];
      data[idx + 2] = rgb[2];
      data[idx + 3] = 255;
    }
  }

  context.putImageData(image_data, 0, 0);
  ground_cache.set(map.id, canvas);
  return canvas;
}

export function clear_ground_cache() {
  ground_cache.clear();
}
