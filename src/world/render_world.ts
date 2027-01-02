import { TILE, type GameMap } from "./maps.ts";
import { draw_interior_details, draw_interior_stone_wall_tile, draw_wooden_bridge_tile, type TileCell } from "./render_buildings.ts";
import { draw_home_ambient } from "./render_scatter.ts";
import { draw_stepping_stone_layer } from "./stepping-stones.ts";
import { get_ground_surface, type GroundSurface } from "./tile-maker.ts";
import { draw_water_overlay } from "./water-overlay.ts";
import { PROJECTION_Y, TILE_SIZE, type Camera, type Point, type WorldSprites } from "./world.ts";

function draw_tile_cell(context: CanvasRenderingContext2D, map: GameMap, cell: TileCell, world_sprites: WorldSprites): void {
  const { c, r, tx, ty, tile_h } = cell;
  const t = map.grid[r][c];
  if (t === TILE.GRASS || t === TILE.FOREST || t === TILE.PATH || t === TILE.WATER || t === TILE.SHALLOW_WATER || t === TILE.STEPPING_STONE) {
    return;
  } else if (t === TILE.BRIDGE) {
    draw_wooden_bridge_tile(context, map, cell);
  } else if (t === TILE.WOOD_FLOOR) {
    context.drawImage(world_sprites.wood_floor, tx, ty, TILE_SIZE, tile_h);
  } else if (t === TILE.WALL) {
    draw_interior_stone_wall_tile(context, tx, ty, tile_h);
  }
}

export function draw_tile_map(
  context: CanvasRenderingContext2D,
  map: GameMap,
  world_sprites: WorldSprites,
  world_time: number,
  player: Point | null | undefined,
  camera: Camera | null = null,
): void {
  const tile_h = Math.round(TILE_SIZE * PROJECTION_Y);
  context.imageSmoothingEnabled = false;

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
      draw_tile_cell(context, map, { c, r, tx: c * TILE_SIZE, ty, tile_h }, world_sprites);
    }
  }

  if (map.id === "home" && surface) {
    draw_home_ambient(context, map, surface, { tile_h, world_time, player });
  } else if (map.id === "mill_interior") {
    draw_interior_details(context, tile_h);
  }
}
