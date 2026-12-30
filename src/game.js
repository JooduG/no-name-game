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

export const PLAYER_SPEED = 240;
export const PLAYER_RADIUS_X = 16;
export const PLAYER_RADIUS_Y = 12;
const MAX_DELTA_SECONDS = 0.05;

export function create_game_state() {
  return { player: { x: ROOM_WORLD_WIDTH / 2, y: ROOM_WORLD_HEIGHT / 2, facing: 1, walk_phase: 0, is_moving: false } };
}

export function compute_movement_vector(pressed_keys) {
  let x = 0;
  let y = 0;

  if (pressed_keys.has("KeyW")) y -= 1;
  if (pressed_keys.has("KeyS")) y += 1;
  if (pressed_keys.has("KeyA")) x -= 1;
  if (pressed_keys.has("KeyD")) x += 1;

  if (x !== 0 && y !== 0) {
    x *= Math.SQRT1_2;
    y *= Math.SQRT1_2;
  }

  return { x, y };
}

export function update_game_state(state, pressed_keys, delta_seconds) {
  const clamped_delta = Math.min(Math.max(delta_seconds, 0), MAX_DELTA_SECONDS);
  const direction = compute_movement_vector(pressed_keys);
  const player = state.player;
  const is_moving = direction.x !== 0 || direction.y !== 0;

  player.is_moving = is_moving;
  if (direction.x !== 0) {
    player.facing = direction.x < 0 ? -1 : 1;
  }

  if (is_moving) {
    player.x += direction.x * PLAYER_SPEED * clamped_delta;
    player.y += direction.y * PLAYER_SPEED * clamped_delta;
    player.walk_phase += clamped_delta * 10;
  } else {
    player.walk_phase = 0;
  }

  const min_x = PLAYER_RADIUS_X;
  const max_x = ROOM_WORLD_WIDTH - PLAYER_RADIUS_X;
  const min_y = PLAYER_RADIUS_Y;
  const max_y = ROOM_WORLD_HEIGHT - PLAYER_RADIUS_Y;

  player.x = Math.min(Math.max(player.x, min_x), max_x);
  player.y = Math.min(Math.max(player.y, min_y), max_y);
}

function draw_room(context, sprites) {
  const wall_top = ROOM_TOP - WALL_HEIGHT;
  const floor_height = Math.round(ROOM_SCREEN_HEIGHT);
  const floor_tile_width = sprites.floor.width * 4;
  const floor_tile_height = sprites.floor.height * 4;
  const floor_rows = Math.ceil(floor_height / floor_tile_height);

  context.imageSmoothingEnabled = false;

  // North stone-brick wall
  for (let col = 0; col < ROOM_COLUMNS; col += 1) {
    context.drawImage(sprites.wall, ROOM_LEFT + col * TILE_SIZE, wall_top, TILE_SIZE, WALL_HEIGHT);
  }

  // Courtyard stone flagstones clipped cleanly to the exact room floor box
  context.save();
  context.beginPath();
  context.rect(ROOM_LEFT, ROOM_TOP, ROOM_WORLD_WIDTH, floor_height);
  context.clip();
  for (let row = 0; row < floor_rows; row += 1) {
    const tile_y = ROOM_TOP + row * floor_tile_height;
    for (let col = 0; col < ROOM_COLUMNS; col += 1) {
      const tile_x = ROOM_LEFT + col * floor_tile_width;
      context.drawImage(sprites.floor, tile_x, tile_y, floor_tile_width, floor_tile_height);
    }
  }
  context.restore();

  // Crisp room border
  context.strokeStyle = "#1e222c";
  context.lineWidth = 4;
  context.strokeRect(ROOM_LEFT, wall_top, ROOM_WORLD_WIDTH, WALL_HEIGHT + floor_height);
}

function draw_player(context, player, sprites) {
  const foot_x = Math.round(ROOM_LEFT + player.x);
  const foot_y = Math.round(ROOM_TOP + player.y * PROJECTION_Y);
  const bob = player.is_moving ? Math.round(Math.abs(Math.sin(player.walk_phase)) * 4) : 0;

  const shadow_width = sprites.shadow.width * 4;
  const shadow_height = sprites.shadow.height * 4;
  context.imageSmoothingEnabled = false;
  context.drawImage(sprites.shadow, foot_x - Math.round(shadow_width / 2), foot_y - Math.round(shadow_height / 2), shadow_width, shadow_height);

  const hero_width = sprites.hero.width * 4;
  const hero_height = sprites.hero.height * 4;
  context.save();
  context.translate(foot_x, foot_y - bob);
  context.scale(player.facing, 1);
  context.imageSmoothingEnabled = false;
  // Body center sits around col 6.5 (26px at 4x); feet sit on row 15.
  context.drawImage(sprites.hero, -26, -hero_height + 4, hero_width, hero_height);
  context.restore();
}

export function render_game(context, state, sprites) {
  context.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  context.fillStyle = "#14171f";
  context.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  draw_room(context, sprites);
  draw_player(context, state.player, sprites);
}
