import { get_house_door_pos, is_house_tile_solid, type HouseDefinition } from "./houses.ts";
import { get_interior_exit_portal, type InteriorDefinition } from "./interiors.ts";
import { TILE_SIZE, type Point } from "./world.ts";

// Tile codes
export const TILE = {
  GRASS: 0,
  FOREST: 1,
  PATH: 2,
  WATER: 3,
  BRIDGE: 4,
  STEPPING_STONE: 5,
  WOOD_FLOOR: 6,
  WALL: 7,
  SHALLOW_WATER: 8,
} as const;

type TileCode = (typeof TILE)[keyof typeof TILE];

interface WaterFlow {
  readonly flowX: number;
  readonly flowY: number;
  readonly sway: number;
}

interface Portal {
  x: number;
  y: number;
  radius: number;
  target_map: string;
  target_x: number;
  target_y: number;
}

export interface TreeDefinition {
  kind: "pine" | "oak";
  x: number;
  y: number;
  radius: Point;
}

export interface FurnitureDefinition {
  kind: "bed" | "table" | "millstone";
  x: number;
  y: number;
  radius: Point;
}

export interface GameMap {
  id: string;
  name: string;
  cols: number;
  rows: number;
  width: number;
  height: number;
  grid: TileCode[][];
  get_water_flow?: (col: number, row: number) => WaterFlow;
  trees: TreeDefinition[];
  houses: HouseDefinition[];
  interior: InteriorDefinition | null;
  furniture: FurnitureDefinition[];
  spawn: Point;
  dummy_pos: Point | null;
  slime_pos: Point | null;
  portals: Portal[];
}

const SOLID_TILES = new Set<TileCode>([TILE.WATER, TILE.SHALLOW_WATER, TILE.WALL]);

// Solid tiles whose corners can be diagonally bridged/beveled (excludes WALL, future cliffs, etc.)
const DIAGONAL_CUTTABLE_SOLIDS = new Set<TileCode>([TILE.WATER, TILE.SHALLOW_WATER]);
// Walkable tiles that shouldn't connect diagonally across water (e.g. bridges have side railings)
const NO_DIAGONAL_CORNER_TILES = new Set<TileCode>([TILE.BRIDGE]);

const DIAGONAL_BRIDGE_HALF_SPAN = 20;
const INNER_CORNER_HALF_SPAN = 12;
const DIAGONAL_BRIDGE_REACH = 56;

export const STILL_FLOW: WaterFlow = Object.freeze({ flowX: 0, flowY: 0, sway: 0 });
const DEEP_FLOW: WaterFlow = Object.freeze({ flowX: 0, flowY: 1, sway: 0 });
const SHALLOW_FLOW: WaterFlow = Object.freeze({ flowX: 0, flowY: 0.35, sway: 1 });

export function get_water_flow(map: Partial<Pick<GameMap, "get_water_flow">> | null | undefined, col: number, row: number): WaterFlow {
  return map?.get_water_flow ? map.get_water_flow(col, row) : STILL_FLOW;
}

// Build a 22x16 Home Valley grid matching home-map-sketch.png
function paint_home_forest(grid: TileCode[][], cols: number, rows: number): void {
  // Dark forest framing the valley (omitting the bottom edge row so no seam sliver peeks in)
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (r <= 1 || c <= 1 || c >= cols - 2) {
        grid[r][c] = TILE.FOREST;
      } else if (r === 2 && (c <= 4 || c >= 14)) {
        grid[r][c] = TILE.FOREST;
      } else if (c === 2 && (r <= 6 || r >= 11)) {
        grid[r][c] = TILE.FOREST;
      } else if (c === cols - 3 && (r <= 4 || r >= 10)) {
        grid[r][c] = TILE.FOREST;
      }
    }
  }
}

function paint_home_river(grid: TileCode[][]): void {
  // River running north -> south, slightly curving from east at top, fanning out south
  for (let r = 0; r <= 1; r += 1) {
    grid[r][11] = TILE.WATER;
    grid[r][12] = TILE.WATER;
  }
  for (let r = 2; r <= 10; r += 1) {
    grid[r][10] = TILE.WATER;
    grid[r][11] = TILE.WATER;
  }
  // Wide shallow water fanning out at the south (rows 11-15)
  grid[11][9] = TILE.SHALLOW_WATER;
  grid[11][10] = TILE.WATER;
  grid[11][11] = TILE.WATER;
  grid[11][12] = TILE.SHALLOW_WATER;
  for (let r = 12; r <= 15; r += 1) {
    const west = r === 12 ? 8 : r === 13 ? 7 : 6;
    const east = r === 12 ? 13 : r === 13 ? 14 : 15;
    for (let c = west; c <= east; c += 1) {
      grid[r][c] = TILE.SHALLOW_WATER;
    }
  }
  // Bottom-center meadow patch poking into the south edge of the shallow basin
  grid[15][10] = TILE.GRASS;
  grid[15][11] = TILE.GRASS;
}

function paint_home_paths_and_stones(grid: TileCode[][]): void {
  // Dirt path from west edge off the map -> curving to bridge -> east to house door
  for (let c = 0; c <= 9; c += 1) {
    const r = c <= 4 ? 9 : c <= 6 ? 9 : 8;
    grid[r][c] = TILE.PATH;
  }
  // Smooth connector at bend
  grid[8][6] = TILE.PATH;
  grid[9][7] = TILE.PATH;

  // Wooden bridge across the river south of the house (row 8, cols 10-11)
  grid[8][10] = TILE.BRIDGE;
  grid[8][11] = TILE.BRIDGE;

  // Path from east side of bridge up to watermill door
  grid[8][12] = TILE.PATH;
  grid[8][13] = TILE.PATH;
  grid[7][13] = TILE.PATH;
  // Clearing around door and east yard for dummy
  for (let c = 12; c <= 16; c += 1) {
    if (c !== 13) grid[7][c] = TILE.GRASS;
  }
  for (let c = 14; c <= 16; c += 1) {
    grid[8][c] = TILE.GRASS;
  }

  // Stepping stones forming a walkable crossing across the wide shallow water (row 13)
  for (let c = 7; c <= 14; c += 1) {
    grid[13][c] = TILE.STEPPING_STONE;
  }
  grid[12][10] = TILE.STEPPING_STONE;
  grid[14][11] = TILE.STEPPING_STONE;

  // Extra scattered stepping stones for visual fidelity to sketch
  grid[14][8] = TILE.STEPPING_STONE;
  grid[15][9] = TILE.STEPPING_STONE;
  grid[14][13] = TILE.STEPPING_STONE;
  grid[12][12] = TILE.STEPPING_STONE;
}

function build_home_grid(): TileCode[][] {
  const cols = 22;
  const rows = 16;
  const grid: TileCode[][] = Array.from({ length: rows }, () => Array<TileCode>(cols).fill(TILE.GRASS));
  paint_home_forest(grid, cols, rows);
  paint_home_river(grid);
  paint_home_paths_and_stones(grid);
  return grid;
}

// Forest trees placed around the valley (avoiding river, path, bridge, house, clearings)
function build_home_trees(): TreeDefinition[] {
  const trees: Array<{ kind: "pine" | "oak"; col: number; row: number }> = [
    // North forest wall
    { kind: "pine", col: 0.5, row: 0.8 },
    { kind: "oak", col: 2.2, row: 0.9 },
    { kind: "pine", col: 3.8, row: 0.7 },
    { kind: "oak", col: 5.5, row: 1.0 },
    { kind: "pine", col: 7.2, row: 0.8 },
    { kind: "oak", col: 8.8, row: 1.2 },
    { kind: "pine", col: 13.8, row: 0.8 },
    { kind: "oak", col: 15.6, row: 1.0 },
    { kind: "pine", col: 17.5, row: 0.9 },
    { kind: "oak", col: 19.3, row: 1.1 },
    { kind: "pine", col: 20.8, row: 0.8 },

    // West forest frame
    { kind: "oak", col: 0.7, row: 2.4 },
    { kind: "pine", col: 1.8, row: 3.1 },
    { kind: "oak", col: 0.8, row: 4.7 },
    { kind: "pine", col: 1.6, row: 6.2 },
    { kind: "oak", col: 0.8, row: 7.6 },
    // Leave rows 8.5-9.5 open for west dirt path
    { kind: "pine", col: 0.9, row: 11.2 },
    { kind: "oak", col: 2.1, row: 12.1 },
    { kind: "pine", col: 0.8, row: 13.8 },
    { kind: "oak", col: 2.4, row: 14.8 },
    { kind: "pine", col: 4.2, row: 14.4 },
    { kind: "oak", col: 4.4, row: 11.6 },

    // West clearing border (framing the slime combat area)
    { kind: "pine", col: 3.6, row: 2.6 },
    { kind: "oak", col: 6.4, row: 2.4 },
    { kind: "pine", col: 8.4, row: 3.2 },
    { kind: "oak", col: 8.2, row: 5.4 },
    { kind: "pine", col: 3.2, row: 5.2 },
    { kind: "oak", col: 3.4, row: 7.3 },

    // East bank forest framing the watermill & dummy yard
    { kind: "pine", col: 14.2, row: 2.5 },
    { kind: "oak", col: 16.4, row: 2.6 },
    { kind: "pine", col: 18.6, row: 2.8 },
    { kind: "oak", col: 20.4, row: 3.4 },
    { kind: "pine", col: 19.2, row: 5.2 },
    { kind: "oak", col: 20.6, row: 6.8 },
    { kind: "pine", col: 19.4, row: 8.8 },
    { kind: "oak", col: 20.5, row: 10.6 },
    { kind: "pine", col: 17.6, row: 10.8 },
    { kind: "oak", col: 18.8, row: 12.8 },
    { kind: "pine", col: 16.8, row: 14.4 },
    { kind: "oak", col: 19.2, row: 14.8 },
    { kind: "pine", col: 14.4, row: 10.6 },
  ];

  return trees.map((t) => ({
    kind: t.kind,
    x: t.col * TILE_SIZE,
    y: t.row * TILE_SIZE,
    radius: { x: 18, y: 12 },
  }));
}

function build_interior_map(def: InteriorDefinition): GameMap {
  const door_set = new Set(def.door_cols);
  const grid: TileCode[][] = Array.from({ length: def.rows }, (_, r) =>
    Array.from({ length: def.cols }, (_, c): TileCode => {
      if (r === def.rows - 1 && door_set.has(c)) return TILE.WOOD_FLOOR;
      if (r === 0 || r === def.rows - 1 || c === 0 || c === def.cols - 1) {
        return TILE.WALL;
      }
      return TILE.WOOD_FLOOR;
    }),
  );
  return {
    id: def.id,
    name: def.name,
    cols: def.cols,
    rows: def.rows,
    width: def.cols * TILE_SIZE,
    height: def.rows * TILE_SIZE,
    grid,
    trees: [],
    houses: [],
    interior: def,
    furniture: def.furniture.map((item) => ({
      kind: item.kind,
      x: item.col * TILE_SIZE,
      y: item.row * TILE_SIZE,
      radius: item.radius,
    })),
    spawn: def.spawn,
    dummy_pos: null,
    slime_pos: null,
    portals: [get_interior_exit_portal(def)],
  };
}

const HOME_WATERMILL: HouseDefinition = {
  id: "watermill",
  col: 12,
  row: 5,
  width_tiles: 3,
  depth_tiles: 2,
  wall_height_tiles: 1.5,
  roof_height_tiles: 2.0,
  wall_palette: "cream_plaster",
  roof_palette: "golden_thatch",
  trim_palette: "dark_oak",
  door: { col_offset: 1, radius: 30 },
  attachments: [],
};

const HOME_SIDE_COTTAGE: HouseDefinition = {
  id: "side_cottage",
  col: 16,
  row: 5,
  width_tiles: 3,
  depth_tiles: 2,
  wall_height_tiles: 1.5,
  roof_height_tiles: 2.0,
  wall_palette: "cream_plaster",
  roof_palette: "golden_thatch",
  trim_palette: "dark_oak",
  door: { col_offset: 1, radius: 30 },
  attachments: [],
};

const HOME_DOOR_POS = get_house_door_pos(HOME_WATERMILL) ?? { x: 13.5 * TILE_SIZE, y: 7 * TILE_SIZE + 8 };

export const HOME_MAP: GameMap = {
  id: "home",
  name: "Home Valley",
  cols: 22,
  rows: 16,
  width: 22 * TILE_SIZE,
  height: 16 * TILE_SIZE,
  grid: build_home_grid(),
  get_water_flow(col: number, row: number): WaterFlow {
    const c = Math.min(Math.max(col, 0), this.cols - 1);
    const r = Math.min(Math.max(row, 0), this.rows - 1);
    const t = this.grid[r][c];
    if (t === TILE.WATER || t === TILE.BRIDGE) return DEEP_FLOW;
    if (t === TILE.SHALLOW_WATER || t === TILE.STEPPING_STONE) return SHALLOW_FLOW;
    return STILL_FLOW;
  },
  trees: build_home_trees(),
  houses: [HOME_WATERMILL, HOME_SIDE_COTTAGE],
  interior: null,
  furniture: [],
  spawn: { x: HOME_DOOR_POS.x, y: 7.85 * TILE_SIZE },
  dummy_pos: { x: 16.0 * TILE_SIZE, y: 9.8 * TILE_SIZE },
  slime_pos: { x: 5.5 * TILE_SIZE, y: 6.2 * TILE_SIZE },
  portals: [
    {
      x: HOME_DOOR_POS.x,
      y: HOME_DOOR_POS.y,
      radius: HOME_WATERMILL.door?.radius ?? 30,
      target_map: "mill_interior",
      target_x: 5.0 * TILE_SIZE,
      target_y: 5.85 * TILE_SIZE,
    },
  ],
};

const MILL_INTERIOR_DEF: InteriorDefinition = {
  id: "mill_interior",
  name: "Watermill Interior",
  cols: 10,
  rows: 8,
  wall_height_tiles: 1.5,
  wall_palette: "cream_plaster",
  trim_palette: "dark_oak",
  floor_palette: "dark_oak",
  floor_tone: "interior_light",
  door_cols: [4, 5],
  spawn: { x: 5.0 * TILE_SIZE, y: 6.0 * TILE_SIZE },
  exit_target: { map_id: "home", x: HOME_DOOR_POS.x, y: 7.75 * TILE_SIZE },
  furniture: [
    { kind: "bed", col: 2.0, row: 2.1, radius: { x: 24, y: 20 } },
    { kind: "table", col: 7.4, row: 2.5, radius: { x: 26, y: 16 } },
    { kind: "millstone", col: 2.1, row: 4.8, radius: { x: 24, y: 18 } },
  ],
};

const MILL_INTERIOR_MAP: GameMap = build_interior_map(MILL_INTERIOR_DEF);

const MAPS: Record<string, GameMap> = { home: HOME_MAP, mill_interior: MILL_INTERIOR_MAP };

export function get_map(map_id: string | null | undefined): GameMap {
  return (map_id ? MAPS[map_id] : undefined) ?? HOME_MAP;
}

function is_tile_solid(map: GameMap, col: number, row: number): boolean {
  if (col < 0 || row < 0 || col >= map.cols || row >= map.rows) return true;
  return SOLID_TILES.has(map.grid[row][col]) || is_house_tile_solid(map.houses, col, row);
}

function is_diagonal_walkable(map: GameMap, col: number, row: number): boolean {
  if (col < 0 || row < 0 || col >= map.cols || row >= map.rows) return false;
  const tile = map.grid[row][col];
  return !SOLID_TILES.has(tile) && !NO_DIAGONAL_CORNER_TILES.has(tile);
}

function is_diagonal_corner_passable(map: GameMap, x: number, y: number, col: number, row: number): boolean {
  if (col < 0 || row < 0 || col >= map.cols || row >= map.rows) return false;
  if (!DIAGONAL_CUTTABLE_SOLIDS.has(map.grid[row][col])) return false;

  const vx = Math.round(x / TILE_SIZE);
  const vy = Math.round(y / TILE_SIZE);
  const dx = x - vx * TILE_SIZE;
  const dy = y - vy * TILE_SIZE;

  // NW <-> SE diagonal corner between any two open walkable tiles
  const is_nw_se_flank = (col === vx && row === vy - 1) || (col === vx - 1 && row === vy);
  if (is_nw_se_flank && is_diagonal_walkable(map, vx - 1, vy - 1) && is_diagonal_walkable(map, vx, vy)) {
    const opp_col = col === vx ? vx - 1 : vx;
    const opp_row = row === vy - 1 ? vy : vy - 1;
    const half_span = is_tile_solid(map, opp_col, opp_row) ? DIAGONAL_BRIDGE_HALF_SPAN : INNER_CORNER_HALF_SPAN;
    if (Math.abs(dx - dy) <= half_span && Math.abs(dx + dy) <= DIAGONAL_BRIDGE_REACH) {
      return true;
    }
  }

  // NE <-> SW diagonal corner between any two open walkable tiles
  const is_ne_sw_flank = (col === vx - 1 && row === vy - 1) || (col === vx && row === vy);
  if (is_ne_sw_flank && is_diagonal_walkable(map, vx, vy - 1) && is_diagonal_walkable(map, vx - 1, vy)) {
    const opp_col = col === vx ? vx - 1 : vx;
    const opp_row = row === vy ? vy - 1 : vy;
    const half_span = is_tile_solid(map, opp_col, opp_row) ? DIAGONAL_BRIDGE_HALF_SPAN : INNER_CORNER_HALF_SPAN;
    if (Math.abs(dx + dy) <= half_span && Math.abs(dx - dy) <= DIAGONAL_BRIDGE_REACH) {
      return true;
    }
  }

  return false;
}

function is_position_blocked(map: GameMap, x: number, y: number, radius: Point): boolean {
  const rx = radius.x;
  const ry = radius.y;

  // Map bounds
  if (x - rx < 0 || x + rx > map.width || y - ry < 0 || y + ry > map.height) {
    return true;
  }

  // Check overlapping tile corners
  const min_c = Math.floor((x - rx) / TILE_SIZE);
  const max_c = Math.floor((x + rx) / TILE_SIZE);
  const min_r = Math.floor((y - ry) / TILE_SIZE);
  const max_r = Math.floor((y + ry) / TILE_SIZE);
  for (let r = min_r; r <= max_r; r += 1) {
    for (let c = min_c; c <= max_c; c += 1) {
      if (is_tile_solid(map, c, r) && !is_diagonal_corner_passable(map, x, y, c, r)) {
        return true;
      }
    }
  }

  // Tree trunk colliders
  for (const tree of map.trees) {
    const dx = x - tree.x;
    const dy = y - tree.y;
    if (Math.abs(dx) < tree.radius.x + rx * 0.5 && Math.abs(dy) < tree.radius.y + ry * 0.5) {
      return true;
    }
  }

  // Interior furniture colliders
  for (const item of map.furniture) {
    const dx = x - item.x;
    const dy = y - item.y;
    if (Math.abs(dx) < item.radius.x + rx * 0.5 && Math.abs(dy) < item.radius.y + ry * 0.5) {
      return true;
    }
  }

  return false;
}

export function move_with_collision(map: GameMap, entity: Point, dx: number, dy: number, radius: Point): void {
  const next_x = Math.min(Math.max(entity.x + dx, radius.x), map.width - radius.x);
  const next_y = Math.min(Math.max(entity.y + dy, radius.y), map.height - radius.y);

  // Test combined diagonal step first so movement glides smoothly across diagonal corners
  if (dx !== 0 && dy !== 0 && !is_position_blocked(map, next_x, next_y, radius)) {
    entity.x = next_x;
    entity.y = next_y;
    return;
  }

  if (!is_position_blocked(map, next_x, entity.y, radius)) {
    entity.x = next_x;
  }
  if (!is_position_blocked(map, entity.x, next_y, radius)) {
    entity.y = next_y;
  }
}
