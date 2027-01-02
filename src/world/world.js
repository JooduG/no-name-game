import floor_url from "./tiles/floor.png";
import wall_url from "./tiles/wall.png";
import grass_light_url from "./tiles/grass_light.png";
import grass_dark_url from "./tiles/grass_dark.png";
import path_url from "./tiles/path.png";
import water_url from "./tiles/water.png";
import bridge_url from "./tiles/bridge.png";
import stepping_stone_url from "./tiles/stepping_stone.png";
import wood_floor_url from "./tiles/wood_floor.png";
import stone_wall_url from "./tiles/stone_wall.png";
import tree_oak_url from "./tiles/tree_oak.png";
import tree_pine_url from "./tiles/tree_pine.png";
import bed_url from "./tiles/bed.png";
import table_url from "./tiles/table.png";
import millstone_url from "./tiles/millstone.png";
import watermill_house_url from "./tiles/watermill_house.png";

// 45-degree asymmetric three-quarter projection (straight rotation, no diamond grid)
export const PROJECTION_Y = Math.SQRT1_2;
export const CAMERA_ZOOM = 2;

export const TILE_SIZE = 64;
export const ROOM_COLUMNS = 10;
export const ROOM_ROWS = 8;
export const ROOM_WORLD_WIDTH = ROOM_COLUMNS * TILE_SIZE;
export const ROOM_WORLD_HEIGHT = ROOM_ROWS * TILE_SIZE;
export const ROOM_SCREEN_HEIGHT = ROOM_WORLD_HEIGHT * PROJECTION_Y;
export const WALL_HEIGHT = 64;

export const FLOOR_TILE = floor_url;
export const WALL_TILE = wall_url;

export const WORLD_TILES = {
  grass_light: grass_light_url,
  grass_dark: grass_dark_url,
  path: path_url,
  water: water_url,
  bridge: bridge_url,
  stepping_stone: stepping_stone_url,
  wood_floor: wood_floor_url,
  stone_wall: stone_wall_url,
  tree_oak: tree_oak_url,
  tree_pine: tree_pine_url,
  bed: bed_url,
  table: table_url,
  millstone: millstone_url,
  watermill_house: watermill_house_url,
};

export function clamp_to_room(entity, radius, bounds = null) {
  const width = bounds?.width ?? ROOM_WORLD_WIDTH;
  const height = bounds?.height ?? ROOM_WORLD_HEIGHT;
  entity.x = Math.min(Math.max(entity.x, radius.x), width - radius.x);
  entity.y = Math.min(Math.max(entity.y, radius.y), height - radius.y);
}

export function compute_camera(player, viewport_width, viewport_height, zoom = CAMERA_ZOOM, map = null) {
  const half_width = viewport_width / (2 * zoom);
  const half_height = viewport_height / (2 * zoom);
  const min_x = 0;
  const max_x = map ? map.width : ROOM_WORLD_WIDTH;
  const min_y = map ? (map.id === "mill_interior" ? -WALL_HEIGHT : 0) : -WALL_HEIGHT;
  const max_y = map ? map.height * PROJECTION_Y : ROOM_SCREEN_HEIGHT;

  const x = half_width * 2 >= max_x - min_x ? (min_x + max_x) / 2 : Math.min(Math.max(player.x, min_x + half_width), max_x - half_width);
  const target_y = player.y * PROJECTION_Y;
  const y = half_height * 2 >= max_y - min_y ? (min_y + max_y) / 2 : Math.min(Math.max(target_y, min_y + half_height), max_y - half_height);

  return { x, y, zoom, viewport_width, viewport_height };
}

export function client_to_world(client_x, client_y, rect, camera) {
  const scale_x = rect.width > 0 ? camera.viewport_width / rect.width : 1;
  const scale_y = rect.height > 0 ? camera.viewport_height / rect.height : 1;
  const canvas_x = (client_x - rect.left) * scale_x;
  const canvas_y = (client_y - rect.top) * scale_y;
  const screen_x = (canvas_x - camera.viewport_width / 2) / camera.zoom + camera.x;
  const screen_y = (canvas_y - camera.viewport_height / 2) / camera.zoom + camera.y;
  return {
    x: screen_x,
    y: screen_y / PROJECTION_Y,
  };
}
