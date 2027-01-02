import { get_water_flow, TILE } from "./maps.js";
import { BIOME_LIST, get_ground_surface, hash_pixel, is_water_tile } from "./tile_maker.js";
import { draw_water_overlay, WATER_ANIM_FPS } from "./water_overlay.js";
import { PROJECTION_Y, TILE_SIZE } from "./world.js";

export { draw_water_overlay };

// Set to 0 if you prefer completely static grass tufts.
export const GRASS_SWAY_FPS = 2;

// Color-by-numbers sweeping grass tuft silhouettes:
// '.' = empty, 'd' = deep root/core, '1' = blade underside,
// '2' = lit blade body, '3' = sunlit tip, 's' = grounded contact shadow.
const GRASS_TUFT_VARIANTS = [
  // Variant 0: Tall 3-blade sweeping tuft with shaded undersides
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
  // Variant 1: Compact 3-blade sprout
  [".....3.....", ".3..32...3.", ".2..21..32.", "..2121.21..", "..11d111...", "...1dd1....", "....ddd....", "...sddds...", "....sss...."],
  // Variant 2: Airy 4-blade clump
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
const shade_cache = new Map();

// Stepping stone pixel palette:
// '.' = empty, 'o' = hard wet-stone outline, 'd' = dark waterline/crevice,
// 's' = 3/4 vertical side wall, 'c' = top crack/pockmark, 't' = matte stone top,
// 'l' = weathered top bevel, 'm' = subtle damp moss fleck, 'w' = crisp underwater shadow.
const STONE_PALETTE = {
  o: "#232a31",
  d: "#353e47",
  s: "#4f5761",
  c: "#656c75",
  t: "#80868e",
  l: "#9ca2aa",
  m: "#3f663a",
  w: "rgba(0, 0, 0, 0.28)",
};

const STONE_FOAM_FILL = "rgba(255, 255, 255, 0.30)";

const STEPPING_STONE_VARIANTS = [
  // Variant 0: Wide faceted river slab (36x22)
  [
    "........oooooooooooo................",
    ".....ooollllllltttttooo.............",
    "....ollltttttttlttttttttoo..........",
    "...olttttctttttlltttttttttoo........",
    "..olttttttctttttttttctttttttto......",
    ".oltttttttcttttttttctttttttttto.....",
    ".olttttttttttttttttctttttttltto.....",
    ".otttttttttctttttttttttttttlttto....",
    "oottttttttcttttttttttttttttlltto....",
    "otttttttttttttttttttcttttttttttto...",
    "otttttttttllttttttttctttttttttttto..",
    "ootttttttlllltttttttttttttllttttoo..",
    ".ossttttttttttttttttttttttlltttsso..",
    ".ossstttllttttttttttttttttttsssdso..",
    "..osssssssstttttttllllttssssssddo...",
    "..odsssssssssssssssssssssssssddoo...",
    "...oddsssmssssdssssssssssddssddo....",
    "....odddmmsssdddssssssdddddddoo.....",
    ".....oooodddddddddddddddddoooo......",
    ".......wwooooooooooooooooooww.......",
    "........wwwwwwwwwwwwwwwwwwww........",
    "..........wwwwwwwwwwwwwwww..........",
  ],
  // Variant 1: Angular notched stone (34x21)
  [
    "......oooooooooooo................",
    "....oollllltttttttoo..............",
    "...ollltttttttttttttooo...........",
    "..olttttttcttttttttttttooo........",
    ".oltttttttcttttttttttttttoo.......",
    ".olttttttttctttttttttcttttoo......",
    ".ottttttttttttttttttctttttto......",
    ".ottttttttttttttttttctttltto......",
    ".ottttttttlltttttttttttllttto.....",
    ".otttttttllltttttttttttttttto.....",
    ".ootttttttttttttttttcttttttto.....",
    "..osstttttttttttttttcttttssso.....",
    "..ossssttttllttttttttttssssdo.....",
    "..odsssssssttttttllttsssssddo.....",
    "...odssssssssssssssssssssddoo.....",
    "...oddssssssdssssssssmsssddo......",
    "....odddsssdddssssssmmdddoo.......",
    ".....oooodddddddddddddoooo........",
    ".......wwoooooooooooooww..........",
    "........wwwwwwwwwwwwwww...........",
    "..........wwwwwwwwwww.............",
  ],
  // Variant 2: Broad low stepping stone (38x20)
  [
    "..........oooooooooooooo..............",
    ".......ooollllltttttttttoo............",
    ".....oolltttttttllttttttttoo..........",
    "...oolttttttctttttttttttttttoo........",
    "..olttttttttctttttttttcttttttto.......",
    ".oltttttttttttttttttttctttttttto......",
    ".otttttttttttttttttttttttttllttto.....",
    "oottttttttcttttttttttttttttlllttto....",
    "ottttttttctttttttllttttttttttttttto...",
    "otttttttttttttttllllttttttttttttttto..",
    "oossttttttttttttttttttttttttttttssso..",
    ".ossssttttttttttttttttttllttttssssdo..",
    "..osssssssttttttttllttttttttsssssddo..",
    "...odsssssssssssssssssssssssssssddoo..",
    "....oddsssssdssssssssssssdssssssddo...",
    ".....odddssdddssssssssssdddssssddo....",
    "......oooodddddddddddddddddddddoo.....",
    "........wwoooooooooooooooooooooww.....",
    ".........wwwwwwwwwwwwwwwwwwwwwww......",
    "...........wwwwwwwwwwwwwwwwwww........",
  ],
  // Variant 3: Chunky compact river rock (32x22)
  [
    "..........oooooooooo............",
    ".......ooollllltttttoo..........",
    ".....oolltttttttttttttoo........",
    "....olttttttcttttttttttto.......",
    "...oltttttttctttttttttttto......",
    "..olttttttttttttttcttttttto.....",
    ".oltttttttttttttttcttttltto.....",
    ".otttttttttctttttttttttlttto....",
    ".ottttttttctttttttttttttttto....",
    "ootttttttttttllttttttttttttto...",
    "otttttttttttlllttttttttttttto...",
    "ootttttttttttttttttttttttttoo...",
    ".ossttttttttttttttttttttttso....",
    ".osssstttlltttttttttttttssdo....",
    ".odsssssssttttttllttttsssddo....",
    "..odssssssssssssssssssssddo.....",
    "..oddsssmssssdssssssssssddo.....",
    "...odddmmsssdddssssssdddoo......",
    "....ooooddddddddddddddooo.......",
    "......wwooooooooooooooww........",
    ".......wwwwwwwwwwwwwwww.........",
    ".........wwwwwwwwwwww...........",
  ],
];

// Embedded threshold slabs that bridge dry-land bank curbs automatically.
const LANDING_SLAB_SIDE = [
  "....oooooooooo......",
  "..oollllltttttoo....",
  ".olttttttttttttto...",
  "olttttttctttttttto..",
  "otttttttcttttttttto.",
  "otttttttttttlltttto.",
  "otttttttttttlltttto.",
  "otttttcttttttttttto.",
  ".ottttcttttttttttoo.",
  ".ossttttttttttttso..",
  "..ossssssstttsssdo..",
  "...odssssssssssddo..",
  "....oodddddddddoo...",
  "......wwooooooww....",
  ".......wwwwwwww.....",
];

const LANDING_SLAB_HORIZ = [
  ".....oooooooooooooo.....",
  "...oollllltttttttttoo...",
  "..olttttttctttttttttto..",
  ".oltttttttcttttttltttto.",
  "ottttttttttttttttlltttto",
  "otttttttllttttttttttttto",
  ".ossttttttttttttttttssso",
  ".osssssttttttttttsssssdo",
  "..odsssssssssssssssssddo",
  "...oddssssdsssssssssddo.",
  "....ooooddddddddddddoo..",
  "......wwoooooooooooww...",
  ".......wwwwwwwwwwwww....",
];

function shade_hex(hex, factor, lift = 0) {
  const key = `${hex}_${factor}_${lift}`;
  const cached = shade_cache.get(key);
  if (cached) return cached;

  const value = Number.parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.max(0, Math.round(((value >> 16) & 255) * factor + lift)));
  const g = Math.min(255, Math.max(0, Math.round(((value >> 8) & 255) * factor + lift)));
  const b = Math.min(255, Math.max(0, Math.round((value & 255) * factor + lift)));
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

function draw_stone_matrix(context, sprite, opts) {
  const { cx, cy, flip_x, upstream_foam = null } = opts;
  const rows = sprite.length;
  const cols = sprite[0].length;
  const base_x = Math.round(cx - cols / 2);
  const base_y = Math.round(cy - rows / 2);

  for (let sy = 0; sy < rows; sy += 1) {
    const row = sprite[sy];
    const py = base_y + sy;
    for (let sx = 0; sx < cols; sx += 1) {
      const src_x = flip_x ? cols - 1 - sx : sx;
      const ch = row[src_x];
      const color = STONE_PALETTE[ch];
      if (!color) continue;

      context.fillStyle = color;
      context.fillRect(base_x + sx, py, 1, 1);

      // Crisp 4 FPS upstream foam chop strictly against exposed north rim
      if (upstream_foam && ch === "o" && py > 0) {
        const above = sy === 0 ? "." : sprite[sy - 1][src_x];
        if (above === "." && (sx + upstream_foam.tick + upstream_foam.phase) % 7 <= 1) {
          context.fillStyle = STONE_FOAM_FILL;
          context.fillRect(base_x + sx, py - 1, 1, 1);
        }
      }
    }
  }
}

function draw_shore_landings(context, cell, shores, jitter) {
  const { c: col, r: row, tx, ty, tile_h } = cell;
  const cx = tx + TILE_SIZE / 2;
  const cy = ty + tile_h / 2;

  if (shores.west) {
    draw_stone_matrix(context, LANDING_SLAB_SIDE, { cx: tx + 2, cy: cy + Math.round(jitter.jy * 0.5), flip_x: false });
  }
  if (shores.east) {
    draw_stone_matrix(context, LANDING_SLAB_SIDE, { cx: tx + TILE_SIZE - 2, cy: cy + Math.round(jitter.jy * 0.5), flip_x: true });
  }
  if (shores.north) {
    draw_stone_matrix(context, LANDING_SLAB_HORIZ, {
      cx: cx + Math.round(jitter.jx * 0.5),
      cy: ty + 3,
      flip_x: hash_pixel(col, row, 421) < 0.5,
    });
  }
  if (shores.south) {
    draw_stone_matrix(context, LANDING_SLAB_HORIZ, {
      cx: cx + Math.round(jitter.jx * 0.5),
      cy: ty + tile_h - 2,
      flip_x: hash_pixel(col, row, 431) < 0.5,
    });
  }
}

function draw_grounded_stepping_stone(context, map, cell, world_time) {
  const { c: col, r: row, tx, ty, tile_h } = cell;
  const cx = tx + TILE_SIZE / 2;
  const cy = ty + tile_h / 2;

  const shores = {
    west: col > 0 && !is_water_tile(map, col - 1, row),
    east: col < map.cols - 1 && !is_water_tile(map, col + 1, row),
    north: row > 0 && !is_water_tile(map, col, row - 1),
    south: row < map.rows - 1 && !is_water_tile(map, col, row + 1),
  };

  let jx = Math.round((hash_pixel(col, row, 401) - 0.5) * 8);
  let jy = Math.round((hash_pixel(col, row, 409) - 0.5) * 8);
  draw_shore_landings(context, cell, shores, { jx, jy });

  // Bias shore-adjacent stepping stones slightly toward dry land for a natural step-off
  if (shores.west && !shores.east) jx = -7;
  else if (shores.east && !shores.west) jx = 7;
  if (shores.north && !shores.south) jy = -5;
  else if (shores.south && !shores.north) jy = 5;

  const variant_idx = Math.floor(hash_pixel(col, row, 439) * STEPPING_STONE_VARIANTS.length);
  const flip_x = hash_pixel(col, row, 443) < 0.5;
  const flow = get_water_flow(map, col, row);
  const upstream_foam =
    flow.flowY > 0
      ? {
          tick: Math.floor(world_time * WATER_ANIM_FPS),
          phase: Math.floor(hash_pixel(col, row, 449) * 7),
        }
      : null;

  draw_stone_matrix(context, STEPPING_STONE_VARIANTS[variant_idx], {
    cx: cx + jx,
    cy: cy + jy,
    flip_x,
    upstream_foam,
  });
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

function draw_tile_cell(context, map, cell, world_sprites, world_time) {
  const { c, r, tx, ty, tile_h } = cell;
  const t = map.grid[r][c];
  if (t === TILE.GRASS || t === TILE.FOREST || t === TILE.PATH || t === TILE.WATER || t === TILE.SHALLOW_WATER) {
    return;
  } else if (t === TILE.BRIDGE) {
    draw_wooden_bridge_tile(context, map, cell);
  } else if (t === TILE.STEPPING_STONE) {
    draw_grounded_stepping_stone(context, map, cell, world_time);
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
  }

  for (let r = 0; r < map.rows; r += 1) {
    const ty = r * tile_h;
    for (let c = 0; c < map.cols; c += 1) {
      draw_tile_cell(context, map, { c, r, tx: c * TILE_SIZE, ty, tile_h }, world_sprites, world_time);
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
