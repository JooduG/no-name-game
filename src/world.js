import floor_url from "./assets/sprites/world/floor.png";
import wall_url from "./assets/sprites/world/wall.png";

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

export const SHADOW_PALETTE = {
  o: "rgba(10, 12, 16, 0.42)",
};

export const SHADOW_SPRITE = ["..oooooooo..", ".oooooooooo.", ".oooooooooo.", "..oooooooo.."];

export function clamp_to_room(entity, radius) {
  entity.x = Math.min(Math.max(entity.x, radius.x), ROOM_WORLD_WIDTH - radius.x);
  entity.y = Math.min(Math.max(entity.y, radius.y), ROOM_WORLD_HEIGHT - radius.y);
}

export function compute_camera(player, viewport_width, viewport_height, zoom = CAMERA_ZOOM) {
  const half_w = viewport_width / (2 * zoom);
  const half_h = viewport_height / (2 * zoom);
  const min_x = 0;
  const max_x = ROOM_WORLD_WIDTH;
  const min_y = -WALL_HEIGHT;
  const max_y = ROOM_SCREEN_HEIGHT;

  const x = half_w * 2 >= max_x - min_x ? (min_x + max_x) / 2 : Math.min(Math.max(player.x, min_x + half_w), max_x - half_w);
  const target_y = player.y * PROJECTION_Y;
  const y = half_h * 2 >= max_y - min_y ? (min_y + max_y) / 2 : Math.min(Math.max(target_y, min_y + half_h), max_y - half_h);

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
