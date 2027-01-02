import { DEFAULT_WOOD_PALETTE, WOOD_PALETTES, type WoodPaletteKey } from "./wood-palette.ts";
import { PROJECTION_Y, TILE_SIZE, type Point } from "./world.ts";

export type ColorQuad = readonly [string, string, string, string];
type ColorTriple = readonly [string, string, string];

export const WALL_PALETTES = {
  cream_plaster: {
    palette: ["#b59f7e", "#d6c4a3", "#e2d3b5", "#ece0c6"] as ColorQuad,
    weave_color: "#cbb896",
  },
} as const;

export const ROOF_PALETTES = {
  golden_thatch: {
    palette: ["#7d551e", "#b07f2e", "#c9983f", "#deb154"] as ColorQuad,
  },
} as const;

export const PLINTH_PALETTES = {
  fieldstone: ["#54575c", "#6f737a", "#888c94"] as ColorTriple,
} as const;

export const TRIM_PALETTES = {
  dark_oak: {
    beam: WOOD_PALETTES.oak,
    plinth: PLINTH_PALETTES.fieldstone,
  },
} as const;

export type WallPaletteKey = keyof typeof WALL_PALETTES;
export type RoofPaletteKey = keyof typeof ROOF_PALETTES;
export type PlinthPaletteKey = keyof typeof PLINTH_PALETTES;
export type TrimPaletteKey = keyof typeof TRIM_PALETTES;

export function resolve_house_wood_palette(house: HouseDefinition, map_wood?: WoodPaletteKey): WoodPaletteKey {
  return house.wood_palette ?? map_wood ?? DEFAULT_WOOD_PALETTE;
}

export interface HouseDoorDefinition {
  col_offset: number;
  radius: number;
}

export interface HouseAttachment {
  kind: string;
  side?: "west" | "east" | "front" | "roof";
  col_offset?: number;
  row_offset?: number;
}

export type RoofShape = "gable_front" | "slope_back";

export interface HouseDefinition {
  id: string;
  col: number;
  row: number;
  width_tiles: number;
  depth_tiles: number;
  wall_height_tiles: number;
  roof_height_tiles: number;
  roof_shape?: RoofShape;
  wall_palette: WallPaletteKey;
  roof_palette: RoofPaletteKey;
  trim_palette: TrimPaletteKey;
  wood_palette?: WoodPaletteKey;
  door?: HouseDoorDefinition;
  attachments?: readonly HouseAttachment[];
}

export interface HouseDimensions {
  width_px: number;
  wall_h: number;
  roof_h: number;
  total_h: number;
  eave_pad_x: number;
  canvas_w: number;
  canvas_h: number;
  draw_x: number;
  draw_y: number;
  base_sy: number;
}

export interface HouseRowSlice {
  kind: "roof" | "wall";
  src_y: number;
  src_h: number;
  sort_y: number;
}

const EAVE_PAD_X = 10;
const DOOR_TRIGGER_OFFSET_Y = 8;

export function is_house_tile_solid(houses: readonly HouseDefinition[], col: number, row: number): boolean {
  for (const house of houses) {
    if (col >= house.col && col < house.col + house.width_tiles && row >= house.row && row < house.row + house.depth_tiles) {
      return true;
    }
  }
  return false;
}

export function get_house_door_pos(house: HouseDefinition): Point | null {
  if (!house.door) return null;
  return {
    x: (house.col + house.door.col_offset + 0.5) * TILE_SIZE,
    y: (house.row + house.depth_tiles) * TILE_SIZE + DOOR_TRIGGER_OFFSET_Y,
  };
}

export function get_house_dimensions(house: HouseDefinition, tile_h: number): HouseDimensions {
  const width_px = house.width_tiles * TILE_SIZE;
  const wall_h = Math.round(house.wall_height_tiles * tile_h);
  const roof_h = Math.round(house.roof_height_tiles * tile_h);
  const total_h = roof_h + wall_h;
  const canvas_w = width_px + EAVE_PAD_X * 2;
  const canvas_h = total_h;
  const base_sy = (house.row + house.depth_tiles) * tile_h;
  const draw_x = house.col * TILE_SIZE - EAVE_PAD_X;
  const draw_y = base_sy - total_h;
  return { width_px, wall_h, roof_h, total_h, eave_pad_x: EAVE_PAD_X, canvas_w, canvas_h, draw_x, draw_y, base_sy };
}

export function get_house_row_slices(house: HouseDefinition, tile_h: number): HouseRowSlice[] {
  const dims = get_house_dimensions(house, tile_h);
  return [
    { kind: "roof", src_y: 0, src_h: dims.roof_h, sort_y: house.row * TILE_SIZE },
    { kind: "wall", src_y: dims.roof_h, src_h: dims.wall_h, sort_y: (house.row + house.depth_tiles) * TILE_SIZE },
  ];
}

export function is_behind_house_roof(house: HouseDefinition, point: Point | null | undefined, tile_h: number): boolean {
  if (!point) return false;
  if (point.y >= house.row * TILE_SIZE) return false;
  const dims = get_house_dimensions(house, tile_h);
  const min_x = house.col * TILE_SIZE - dims.eave_pad_x - 24;
  const max_x = (house.col + house.width_tiles) * TILE_SIZE + dims.eave_pad_x + 24;
  if (point.x < min_x || point.x > max_x) return false;
  const screen_y = point.y * PROJECTION_Y;
  return screen_y >= dims.draw_y - 16 && screen_y <= house.row * tile_h + 16;
}
