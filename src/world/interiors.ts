import type { TrimPaletteKey, WallPaletteKey } from "./houses.ts";
import type { PlankTone } from "./plank-surface.ts";
import { TILE_SIZE, type Point } from "./world.ts";

export interface InteriorFurniturePlacement {
  kind: "bed" | "table" | "millstone";
  col: number;
  row: number;
  radius: Point;
}

export interface InteriorDefinition {
  id: string;
  name: string;
  cols: number;
  rows: number;
  wall_height_tiles: number;
  wall_palette: WallPaletteKey;
  trim_palette: TrimPaletteKey;
  floor_palette: TrimPaletteKey;
  floor_tone: PlankTone;
  door_cols: readonly number[];
  spawn: Point;
  exit_target: { map_id: string; x: number; y: number };
  furniture: readonly InteriorFurniturePlacement[];
}

export interface InteriorDimensions {
  width: number;
  height: number;
  wall_h: number;
  top_pad: number;
  floor_x0: number;
  floor_x1: number;
  floor_y0: number;
  floor_y1: number;
}

export function get_interior_dimensions(def: InteriorDefinition, tile_h: number): InteriorDimensions {
  const wall_h = Math.round(def.wall_height_tiles * tile_h);
  const top_pad = Math.max(0, wall_h - tile_h);
  const width = def.cols * TILE_SIZE;
  const height = top_pad + def.rows * tile_h;
  const floor_x0 = TILE_SIZE;
  const floor_x1 = (def.cols - 1) * TILE_SIZE;
  const floor_y0 = top_pad + tile_h;
  const floor_y1 = top_pad + (def.rows - 1) * tile_h;
  return { width, height, wall_h, top_pad, floor_x0, floor_x1, floor_y0, floor_y1 };
}

export function get_interior_exit_portal(def: InteriorDefinition): {
  x: number;
  y: number;
  radius: number;
  target_map: string;
  target_x: number;
  target_y: number;
} {
  const avg_col = def.door_cols.reduce((sum, c) => sum + c, 0) / Math.max(1, def.door_cols.length);
  return {
    x: (avg_col + 0.5) * TILE_SIZE,
    y: (def.rows - 0.7) * TILE_SIZE,
    radius: 28,
    target_map: def.exit_target.map_id,
    target_x: def.exit_target.x,
    target_y: def.exit_target.y,
  };
}
