import wood_floor_url from "./tiles/wood_floor.png";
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
const ROOM_COLUMNS = 10;
const ROOM_ROWS = 8;
export const ROOM_WORLD_WIDTH = ROOM_COLUMNS * TILE_SIZE;
export const ROOM_WORLD_HEIGHT = ROOM_ROWS * TILE_SIZE;
export const ROOM_SCREEN_HEIGHT = ROOM_WORLD_HEIGHT * PROJECTION_Y;
export const WALL_HEIGHT = 64;

export interface Vec2 {
  x: number;
  y: number;
}

export interface Bounds {
  width: number;
  height: number;
}

export interface Camera {
  x: number;
  y: number;
  zoom: number;
  viewport_width: number;
  viewport_height: number;
}

export const WORLD_TILES = {
  wood_floor: wood_floor_url,
  tree_oak: tree_oak_url,
  tree_pine: tree_pine_url,
  bed: bed_url,
  table: table_url,
  millstone: millstone_url,
  watermill_house: watermill_house_url,
};

export type WorldTileKey = keyof typeof WORLD_TILES;
export type WorldSprites = Record<WorldTileKey, HTMLImageElement>;

export function clamp_to_room(entity: Vec2, radius: Vec2, bounds: Bounds | null = null): void {
  const width = bounds?.width ?? ROOM_WORLD_WIDTH;
  const height = bounds?.height ?? ROOM_WORLD_HEIGHT;
  entity.x = Math.min(Math.max(entity.x, radius.x), width - radius.x);
  entity.y = Math.min(Math.max(entity.y, radius.y), height - radius.y);
}

export function compute_camera(
  player: Vec2,
  viewport_width: number,
  viewport_height: number,
  zoom = CAMERA_ZOOM,
  map: { id: string; width: number; height: number } | null = null,
): Camera {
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

export function client_to_world(client_x: number, client_y: number, rect: Pick<DOMRect, "left" | "top" | "width" | "height">, camera: Camera): Vec2 {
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
