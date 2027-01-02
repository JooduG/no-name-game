import { hash_pixel } from "./biome-field.ts";
import { BIOME_LIST, type BiomeDefinition } from "./biomes.ts";
import { get_house_door_pos, is_house_tile_solid, resolve_house_wood_palette } from "./houses.ts";
import { TILE, type GameMap, type TreeDefinition } from "./maps.ts";
import type { GroundSurface } from "./tile-maker.ts";
import { get_recolored_tree_canvas, get_wood_palette, type WoodPaletteKey } from "./wood-palette.ts";
import { PROJECTION_Y, TILE_SIZE, type Point, type WorldSprites } from "./world.ts";

// Set to 0 if you prefer completely static grass tufts.
const GRASS_SWAY_FPS = 2;

// Color-by-numbers sweeping grass tuft silhouettes:
// '.' = empty, 'd' = deep root/core, '1' = blade underside,
// '2' = lit blade body, '3' = sunlit tip, 's' = grounded contact shadow.
const GRASS_TUFT_VARIANTS = [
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
  [".....3.....", ".3..32...3.", ".2..21..32.", "..2121.21..", "..11d111...", "...1dd1....", "....ddd....", "...sddds...", "....sss...."],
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

const shade_cache = new Map<string, string>();

function clamp_byte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

function shade_hex(hex: string, factor: number, lift = 0): string {
  const key = `${hex}_${factor}_${lift}`;
  const cached = shade_cache.get(key);
  if (cached) return cached;

  const value = Number.parseInt(hex.slice(1), 16);
  const r = clamp_byte(Math.round(((value >> 16) & 255) * factor + lift));
  const g = clamp_byte(Math.round(((value >> 8) & 255) * factor + lift));
  const b = clamp_byte(Math.round((value & 255) * factor + lift));
  const result = `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
  shade_cache.set(key, result);
  return result;
}

function sample_surface_biome(surface: GroundSurface, wx: number, wy: number): BiomeDefinition {
  const sx = Math.min(Math.max(Math.round(wx), 0), surface.width - 1);
  const sy = Math.min(Math.max(Math.round(wy), 0), surface.height - 1);
  return BIOME_LIST[surface.biome_buf[sy * surface.width + sx]];
}

function can_host_foliage(biome: BiomeDefinition | undefined): boolean {
  if (!biome) return false;
  if (typeof biome.supports_foliage === "boolean") return biome.supports_foliage;
  return !biome.isLiquid && biome.border_style !== "crisp";
}

function draw_grass_tuft(context: CanvasRenderingContext2D, tuft: { bx: number; by: number; biome: BiomeDefinition; seed: number; world_time: number }): void {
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

  const colors: Record<string, string> = {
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

export function draw_home_ambient(
  context: CanvasRenderingContext2D,
  map: GameMap,
  surface: GroundSurface,
  state: { tile_h: number; world_time: number; player: Point | null | undefined },
): void {
  const { tile_h, world_time, player } = state;

  for (let r = 2; r < map.rows - 1; r += 1) {
    for (let c = 1; c < map.cols - 2; c += 1) {
      const t = map.grid[r][c];
      if (t !== TILE.GRASS && t !== TILE.FOREST) continue;
      if (is_house_tile_solid(map.houses, c, r)) continue;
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
    const fence_beam = get_wood_palette(map.wood_palette);
    context.fillStyle = fence_beam[2];
    context.fillRect(dx - 38, dy - 18, 5, 16);
    context.fillRect(dx + 34, dy - 18, 5, 16);
    context.fillRect(dx - 38, dy - 14, 14, 3);
    context.fillRect(dx + 25, dy - 14, 14, 3);
  }

  if (player) {
    for (const house of map.houses) {
      const door_pos = get_house_door_pos(house);
      if (!door_pos) continue;
      const door_x = Math.round(door_pos.x);
      const door_y = Math.round(door_pos.y * PROJECTION_Y);
      const dist = Math.hypot(player.x - door_pos.x, player.y - door_pos.y);
      const beam = get_wood_palette(resolve_house_wood_palette(house, map.wood_palette));
      // Wooden doorstep slab matching the house's wood palette
      context.fillStyle = beam[0];
      context.fillRect(door_x - 18, door_y - 4, 36, 8);
      context.fillStyle = beam[1];
      context.fillRect(door_x - 17, door_y - 3, 34, 6);
      context.fillStyle = beam[2];
      context.fillRect(door_x - 17, door_y - 3, 34, 1);
      context.fillStyle = beam[0];
      context.fillRect(door_x - 6, door_y - 3, 1, 6);
      context.fillRect(door_x + 6, door_y - 3, 1, 6);
      if (dist < 72) {
        context.fillStyle = "#ffe599";
        context.font = "bold 11px ui-monospace, monospace";
        context.textAlign = "center";
        context.fillText("↑ Enter", door_x, door_y - 46);
        context.textAlign = "left";
      }
    }
  }
}

export function draw_tree(context: CanvasRenderingContext2D, tree: TreeDefinition, world_sprites: WorldSprites, wood_palette?: WoodPaletteKey): void {
  const foot_x = Math.round(tree.x);
  const foot_y = Math.round(tree.y * PROJECTION_Y);
  const sprite = tree.kind === "pine" ? world_sprites.tree_pine : world_sprites.tree_oak;
  const drawn = get_recolored_tree_canvas(sprite, tree.kind, wood_palette ?? "oak");
  const size = tree.kind === "pine" ? 96 : 92;

  context.fillStyle = "rgba(10, 12, 16, 0.35)";
  context.beginPath();
  context.ellipse(foot_x, foot_y + 2, 24, 9, 0, 0, Math.PI * 2);
  context.fill();

  context.imageSmoothingEnabled = false;
  context.drawImage(drawn, foot_x - Math.round(size / 2), foot_y - size + 12, size, size);
}
