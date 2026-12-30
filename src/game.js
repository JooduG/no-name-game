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

function draw_room(context) {
  const tile_height = TILE_SIZE * PROJECTION_Y;
  const wall_top = ROOM_TOP - WALL_HEIGHT;

  // North wall face
  context.fillStyle = "#3a404d";
  context.fillRect(ROOM_LEFT, wall_top, ROOM_WORLD_WIDTH, WALL_HEIGHT);

  // Wall top cap / trim
  context.fillStyle = "#525b6e";
  context.fillRect(ROOM_LEFT, wall_top, ROOM_WORLD_WIDTH, 10);

  // Subtle vertical stone seams on the north wall
  context.strokeStyle = "rgba(18, 21, 28, 0.35)";
  context.lineWidth = 2;
  for (let col = 1; col < ROOM_COLUMNS; col += 1) {
    const seam_x = ROOM_LEFT + col * TILE_SIZE;
    context.beginPath();
    context.moveTo(seam_x, wall_top + 10);
    context.lineTo(seam_x, ROOM_TOP);
    context.stroke();
  }

  // Foreshortened horizontal/vertical floor grid
  for (let row = 0; row < ROOM_ROWS; row += 1) {
    for (let col = 0; col < ROOM_COLUMNS; col += 1) {
      const tile_x = ROOM_LEFT + col * TILE_SIZE;
      const tile_y = ROOM_TOP + row * tile_height;
      const is_alt = (row + col) % 2 === 0;
      context.fillStyle = is_alt ? "#6d7f5f" : "#647557";
      context.fillRect(tile_x, tile_y, TILE_SIZE, tile_height + 0.5);
    }
  }

  // Contact shadow along the base of the north wall
  const wall_shadow = context.createLinearGradient(0, ROOM_TOP, 0, ROOM_TOP + 22);
  wall_shadow.addColorStop(0, "rgba(12, 16, 12, 0.42)");
  wall_shadow.addColorStop(1, "rgba(12, 16, 12, 0)");
  context.fillStyle = wall_shadow;
  context.fillRect(ROOM_LEFT, ROOM_TOP, ROOM_WORLD_WIDTH, 22);

  // Crisp room border
  context.strokeStyle = "#20242c";
  context.lineWidth = 3;
  context.strokeRect(ROOM_LEFT, wall_top, ROOM_WORLD_WIDTH, WALL_HEIGHT + ROOM_SCREEN_HEIGHT);
  context.beginPath();
  context.moveTo(ROOM_LEFT, ROOM_TOP);
  context.lineTo(ROOM_LEFT + ROOM_WORLD_WIDTH, ROOM_TOP);
  context.stroke();
}

function draw_player(context, player) {
  const foot_x = ROOM_LEFT + player.x;
  const foot_y = ROOM_TOP + player.y * PROJECTION_Y;
  const bob = player.is_moving ? Math.abs(Math.sin(player.walk_phase)) * 4 : 0;
  const stride = player.is_moving ? Math.sin(player.walk_phase) * 5 : 0;

  // Grounded oval shadow
  context.fillStyle = "rgba(10, 14, 10, 0.35)";
  context.beginPath();
  context.ellipse(foot_x, foot_y + 2, 18, 9, 0, 0, Math.PI * 2);
  context.fill();

  context.save();
  context.translate(foot_x, foot_y - bob);
  context.scale(player.facing, 1);

  // Boots
  context.fillStyle = "#3a271c";
  context.fillRect(-10 - stride * 0.6, -9, 8, 9);
  context.fillRect(2 + stride * 0.6, -9, 8, 9);

  // Tunic / torso (front visible)
  context.fillStyle = "#315b8e";
  context.beginPath();
  context.roundRect(-12, -33, 24, 26, 6);
  context.fill();
  context.strokeStyle = "#1b2838";
  context.lineWidth = 2;
  context.stroke();

  // Belt
  context.fillStyle = "#5c3b24";
  context.fillRect(-12, -16, 24, 5);
  context.fillStyle = "#e2c060";
  context.fillRect(-3, -16, 6, 5);

  // Head
  context.fillStyle = "#f0c8a0";
  context.beginPath();
  context.arc(0, -44, 12, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = "#1b2838";
  context.lineWidth = 2;
  context.stroke();

  // Hair cap
  context.fillStyle = "#4b3222";
  context.beginPath();
  context.arc(0, -47, 12, Math.PI, Math.PI * 2);
  context.fill();

  // Eyes (facing slightly toward screen-right before flip)
  context.fillStyle = "#1b2838";
  context.beginPath();
  context.arc(0, -43, 1.8, 0, Math.PI * 2);
  context.arc(6, -43, 1.8, 0, Math.PI * 2);
  context.fill();

  // Sword held in front hand
  context.save();
  context.translate(12, -22);
  context.rotate(0.45 + (player.is_moving ? Math.sin(player.walk_phase) * 0.08 : 0));

  // Blade
  context.fillStyle = "#dfe6ee";
  context.strokeStyle = "#2b3642";
  context.lineWidth = 1.5;
  context.beginPath();
  context.moveTo(0, -3);
  context.lineTo(28, -3);
  context.lineTo(34, 0);
  context.lineTo(28, 3);
  context.lineTo(0, 3);
  context.closePath();
  context.fill();
  context.stroke();

  // Crossguard & grip
  context.fillStyle = "#c9a043";
  context.fillRect(-3, -7, 4, 14);
  context.fillStyle = "#5c3b24";
  context.fillRect(-9, -2.5, 6, 5);
  context.restore();

  // Hand over grip
  context.fillStyle = "#f0c8a0";
  context.beginPath();
  context.arc(10, -21, 4, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = "#1b2838";
  context.lineWidth = 1.5;
  context.stroke();

  context.restore();
}

export function render_game(context, state) {
  context.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  context.fillStyle = "#171a21";
  context.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  draw_room(context);
  draw_player(context, state.player);
}
