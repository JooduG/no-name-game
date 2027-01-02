import { TILE } from "./maps.js";
import { draw_interior_details, draw_interior_stone_wall_tile, draw_wooden_bridge_tile } from "./render_buildings.js";
import { draw_home_ambient } from "./render_scatter.js";
import { draw_stepping_stone_layer } from "./stepping_stones.js";
import { get_ground_surface } from "./tile_maker.js";
import { draw_water_overlay } from "./water_overlay.js";
import { PROJECTION_Y, TILE_SIZE } from "./world.js";

function draw_tile_cell(context, map, cell, world_sprites) {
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

export function draw_tile_map(context, map, world_sprites, world_time, player, camera = null) {
  const tile_h = Math.round(TILE_SIZE * PROJECTION_Y);
  context.imageSmoothingEnabled = false;

  let surface = null;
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
