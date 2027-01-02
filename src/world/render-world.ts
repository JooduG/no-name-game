import { get_interior_surface } from "./interior-maker.ts";
import { TILE, type GameMap } from "./maps.ts";
import { draw_wooden_bridge_tile, type TileCell } from "./render-buildings.ts";
import { draw_home_ambient } from "./render-scatter.ts";
import { draw_stepping_stone_layer } from "./stepping-stones.ts";
import { get_ground_surface, type GroundSurface } from "./tile-maker.ts";
import { draw_water_overlay } from "./water-overlay.ts";
import { PROJECTION_Y, TILE_SIZE, type Camera, type Point, type WorldSprites } from "./world.ts";

function draw_tile_cell(context: CanvasRenderingContext2D, map: GameMap, cell: TileCell): void {
  const { c, r } = cell;
  if (map.grid[r][c] === TILE.BRIDGE) {
    draw_wooden_bridge_tile(context, map, cell);
  }
}

export function draw_tile_map(
  context: CanvasRenderingContext2D,
  map: GameMap,
  _world_sprites: WorldSprites,
  world_time: number,
  player: Point | null | undefined,
  camera: Camera | null = null,
): void {
  const tile_h = Math.round(TILE_SIZE * PROJECTION_Y);
  context.imageSmoothingEnabled = false;

  if (map.interior) {
    const interior_surface = get_interior_surface(map.interior, tile_h);
    context.drawImage(interior_surface.canvas, 0, -interior_surface.dims.top_pad);
    return;
  }

  let surface: GroundSurface | null = null;
  if (map.id === "home") {
    surface = get_ground_surface(map);
    context.drawImage(surface.canvas, 0, 0);
    draw_water_overlay(context, map, surface, world_time, camera);
    draw_stepping_stone_layer(context, map, surface, world_time);
  }

  for (let r = 0; r < map.rows; r += 1) {
    const ty = r * tile_h;
    for (let c = 0; c < map.cols; c += 1) {
      draw_tile_cell(context, map, { c, r, tx: c * TILE_SIZE, ty, tile_h });
    }
  }

  if (map.id === "home" && surface) {
    draw_home_ambient(context, map, surface, { tile_h, world_time, player });
  }
}
