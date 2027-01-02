import { is_water_tile } from "./biome-field.ts";
import { get_house_surface } from "./house-maker.ts";
import { is_behind_house_roof, TRIM_PALETTES, type HouseDefinition, type HouseRowSlice } from "./houses.ts";
import type { FurnitureDefinition, GameMap } from "./maps.ts";
import { get_plank_tile_canvas } from "./plank-surface.ts";
import { PROJECTION_Y, TILE_SIZE, type Point, type WorldSprites } from "./world.ts";

export interface TileCell {
  c: number;
  r: number;
  tx: number;
  ty: number;
  tile_h: number;
}

export function draw_wooden_bridge_tile(context: CanvasRenderingContext2D, map: GameMap, cell: TileCell): void {
  const { c, r, tx: tile_x, ty: tile_y, tile_h } = cell;
  const is_west_end = !is_water_tile(map, c - 1, r);
  const is_east_end = !is_water_tile(map, c + 1, r);

  const beam = TRIM_PALETTES.dark_oak.beam;
  context.fillStyle = "rgba(10, 22, 34, 0.42)";
  context.fillRect(tile_x, tile_y + tile_h - 1, TILE_SIZE, 6);

  context.fillStyle = beam[0];
  context.fillRect(tile_x, tile_y - 2, TILE_SIZE, tile_h + 4);
  const plank_canvas = get_plank_tile_canvas("dark_oak", "vertical", "bridge", tile_h);
  context.imageSmoothingEnabled = false;
  context.drawImage(plank_canvas, 0, 0, TILE_SIZE, tile_h, tile_x, tile_y + 2, TILE_SIZE, tile_h - 4);

  context.fillStyle = beam[1];
  context.fillRect(tile_x, tile_y - 5, TILE_SIZE, 5);
  context.fillRect(tile_x, tile_y + tile_h, TILE_SIZE, 5);
  context.fillStyle = beam[3];
  context.fillRect(tile_x, tile_y - 5, TILE_SIZE, 2);
  context.fillRect(tile_x, tile_y + tile_h, TILE_SIZE, 2);

  context.fillStyle = beam[0];
  if (is_west_end) {
    context.fillRect(tile_x, tile_y - 10, 7, 11);
    context.fillRect(tile_x, tile_y + tile_h - 2, 7, 11);
  }
  if (is_east_end) {
    context.fillRect(tile_x + TILE_SIZE - 7, tile_y - 10, 7, 11);
    context.fillRect(tile_x + TILE_SIZE - 7, tile_y + tile_h - 2, 7, 11);
  }
}

export function draw_interior_stone_wall_tile(context: CanvasRenderingContext2D, tx: number, ty: number, tile_h: number): void {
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

export function draw_interior_details(context: CanvasRenderingContext2D, tile_h: number): void {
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

function draw_house_foundation_footprint(context: CanvasRenderingContext2D, house: HouseDefinition, tile_h: number): void {
  const plinth = TRIM_PALETTES[house.trim_palette].plinth;
  const x = house.col * TILE_SIZE;
  const y = house.row * tile_h;
  const w = house.width_tiles * TILE_SIZE;
  const h = house.depth_tiles * tile_h;

  // Stone body matching the house plinth palette
  context.fillStyle = plinth[1];
  context.fillRect(x, y, w, h);

  // Subtle coursed stone mortar lines
  context.fillStyle = plinth[0];
  for (let ry = 8; ry < h; ry += 8) {
    context.fillRect(x, y + ry, w, 1);
    const stagger = (Math.floor(ry / 8) & 1) * 12;
    for (let rx = stagger; rx < w; rx += 24) {
      context.fillRect(x + rx, y + ry - 8, 1, 8);
    }
  }

  // Crisp north back-wall border + top bevel so the collision edge is unmistakable
  context.fillStyle = plinth[0];
  context.fillRect(x, y, w, 2);
  context.fillStyle = plinth[2];
  context.fillRect(x + 2, y + 2, w - 4, 2);
  context.fillStyle = plinth[0];
  context.fillRect(x, y, 2, h);
  context.fillRect(x + w - 2, y, 2, h);
}

export function draw_house_slice(
  context: CanvasRenderingContext2D,
  house: HouseDefinition,
  slice: HouseRowSlice,
  tile_h: number,
  player: Point | null | undefined,
): void {
  const surface = get_house_surface(house, tile_h);
  const { dims } = surface;

  context.imageSmoothingEnabled = false;
  if (slice.kind === "wall") {
    // Integer-grid contact shadow directly underneath the front wall base
    context.fillStyle = "rgba(10, 12, 16, 0.30)";
    context.fillRect(dims.draw_x + dims.eave_pad_x + 2, dims.base_sy - 1, dims.width_px - 4, 6);
    context.fillStyle = "rgba(10, 12, 16, 0.16)";
    context.fillRect(dims.draw_x + dims.eave_pad_x + 4, dims.base_sy + 5, dims.width_px - 8, 2);
    context.drawImage(surface.canvas, 0, slice.src_y, dims.canvas_w, slice.src_h, dims.draw_x, dims.draw_y + slice.src_y, dims.canvas_w, slice.src_h);
    return;
  }

  const behind = is_behind_house_roof(house, player, tile_h);
  if (behind) {
    draw_house_foundation_footprint(context, house, tile_h);
  }
  context.globalAlpha = behind ? 0.5 : 1;
  context.drawImage(surface.canvas, 0, slice.src_y, dims.canvas_w, slice.src_h, dims.draw_x, dims.draw_y + slice.src_y, dims.canvas_w, slice.src_h);
  context.globalAlpha = 1;
}

export function draw_furniture_item(context: CanvasRenderingContext2D, item: FurnitureDefinition, world_sprites: WorldSprites): void {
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
