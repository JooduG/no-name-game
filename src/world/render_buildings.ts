import { is_water_tile } from "./biome-field.ts";
import type { FurnitureDefinition, GameMap, HouseDefinition } from "./maps.ts";
import { PROJECTION_Y, TILE_SIZE, type WorldSprites } from "./world.ts";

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

export function draw_house_and_wheel(context: CanvasRenderingContext2D, house: HouseDefinition, world_sprites: WorldSprites, world_time: number): void {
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
