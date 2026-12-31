export const CANVAS_WIDTH = 800;
export const CANVAS_HEIGHT = 520;

// 45-degree asymmetric three-quarter projection (straight rotation, no diamond grid)
export const PROJECTION_Y = Math.SQRT1_2;

export const TILE_SIZE = 64;
export const ROOM_COLUMNS = 10;
export const ROOM_ROWS = 8;
export const ROOM_WORLD_WIDTH = ROOM_COLUMNS * TILE_SIZE;
export const ROOM_WORLD_HEIGHT = ROOM_ROWS * TILE_SIZE;
export const ROOM_SCREEN_HEIGHT = ROOM_WORLD_HEIGHT * PROJECTION_Y;
export const WALL_HEIGHT = 64;

export const ROOM_LEFT = (CANVAS_WIDTH - ROOM_WORLD_WIDTH) / 2;
export const ROOM_TOP = (CANVAS_HEIGHT - (WALL_HEIGHT + ROOM_SCREEN_HEIGHT)) / 2 + WALL_HEIGHT;

export const ROOM_PALETTE = {
  a: "#232732", // deep mortar / wall base shadow
  c: "#353b4a", // wall stone dark
  e: "#464e61", // wall stone mid
  f: "#606a80", // wall top rim highlight
  1: "#3c4347", // floor stone seam / crevice
  2: "#4c5559", // floor stone base
  3: "#576166", // floor stone light
  4: "#465249", // subtle moss accent
};

export const SHADOW_PALETTE = {
  o: "rgba(10, 12, 16, 0.42)",
};

export const SHADOW_SPRITE = ["..oooooooo..", ".oooooooooo.", ".oooooooooo.", "..oooooooo.."];

// 16x11 tile (64x44 px at 4x) — muted stone courtyard flagstones
export const FLOOR_TILE = [
  "1111111111111111",
  "1333333213333321",
  "1322222213222221",
  "1222222212224221",
  "1222222212222221",
  "1111111111111111",
  "1332133333332131",
  "1222132222222121",
  "1242122222222121",
  "1222122222222121",
  "1222122222222121",
];

// 16x16 tile (64x64 px at 4x) — stone-brick north wall with top rim and base shadow
export const WALL_TILE = [
  "ffffffffffffffff",
  "eeeeeeeeeeeeeeee",
  "aaaaaaaeeaaaaaaa",
  "eeeeeecaeeeeeeea",
  "eecccecaeeccceca",
  "cccccccaeeeeeeea",
  "aaaaaaaaaaaaaaaa",
  "eeeecaeeeeeecaee",
  "cccecaeccceecaee",
  "cccccaeceeeecaee",
  "aaaaaaaaaaaaaaaa",
  "cccecccaecccecca",
  "cccecccaeceeecca",
  "ccccccccacccccca",
  "aaaaaaaaaaaaaaaa",
  "aaaaaaaaaaaaaaaa",
];

export function clamp_to_room(entity, radius) {
  entity.x = Math.min(Math.max(entity.x, radius.x), ROOM_WORLD_WIDTH - radius.x);
  entity.y = Math.min(Math.max(entity.y, radius.y), ROOM_WORLD_HEIGHT - radius.y);
}

export function client_to_world(client_x, client_y, rect) {
  const scale_x = rect.width > 0 ? CANVAS_WIDTH / rect.width : 1;
  const scale_y = rect.height > 0 ? CANVAS_HEIGHT / rect.height : 1;
  const canvas_x = (client_x - rect.left) * scale_x;
  const canvas_y = (client_y - rect.top) * scale_y;
  return {
    x: canvas_x - ROOM_LEFT,
    y: (canvas_y - ROOM_TOP) / PROJECTION_Y,
  };
}
