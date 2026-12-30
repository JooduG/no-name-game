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

export const SWING_DURATION = 0.22;
export const SWING_ACTIVE_START = 0.06;
export const SWING_ACTIVE_END = 0.15;
export const SWING_COOLDOWN = 0.14;
export const SWING_REACH_MIN = 8;
export const SWING_REACH_MAX = 68;
export const SWING_HALF_HEIGHT = 28;

export const DUMMY_X = 460;
export const DUMMY_Y = 256;
export const DUMMY_MAX_HP = 4;
export const DUMMY_HIT_FLASH = 0.14;
export const DUMMY_RESPAWN_DELAY = 1.2;

export function create_game_state() {
  return {
    player: { x: ROOM_WORLD_WIDTH / 2, y: ROOM_WORLD_HEIGHT / 2, facing: 1, walk_phase: 0, is_moving: false },
    swing: { phase: "idle", elapsed: 0, has_hit: false },
    dummy: { x: DUMMY_X, y: DUMMY_Y, hp: DUMMY_MAX_HP, max_hp: DUMMY_MAX_HP, hit_count: 0, flash_timer: 0, respawn_timer: 0 },
  };
}

export function start_swing(state) {
  if (state.swing.phase !== "idle") return false;
  state.swing.phase = "swinging";
  state.swing.elapsed = 0;
  state.swing.has_hit = false;
  return true;
}

export function is_swing_active(swing) {
  return swing.phase === "swinging" && swing.elapsed >= SWING_ACTIVE_START && swing.elapsed < SWING_ACTIVE_END;
}

export function get_swing_hitbox(player) {
  if (player.facing === 1) {
    return {
      min_x: player.x + SWING_REACH_MIN,
      max_x: player.x + SWING_REACH_MAX,
      min_y: player.y - SWING_HALF_HEIGHT,
      max_y: player.y + SWING_HALF_HEIGHT,
    };
  }
  return {
    min_x: player.x - SWING_REACH_MAX,
    max_x: player.x - SWING_REACH_MIN,
    min_y: player.y - SWING_HALF_HEIGHT,
    max_y: player.y + SWING_HALF_HEIGHT,
  };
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

function advance_dummy_timers(dummy, delta) {
  if (dummy.flash_timer > 0) {
    dummy.flash_timer = Math.max(0, dummy.flash_timer - delta);
  }
  if (dummy.hp === 0 && dummy.respawn_timer > 0) {
    dummy.respawn_timer -= delta;
    if (dummy.respawn_timer <= 0) {
      dummy.respawn_timer = 0;
      dummy.hp = dummy.max_hp;
    }
  }
}

function advance_swing(swing, delta) {
  if (swing.phase === "swinging") {
    swing.elapsed += delta;
    if (swing.elapsed >= SWING_DURATION) {
      swing.phase = "cooldown";
      swing.elapsed = 0;
    }
  } else if (swing.phase === "cooldown") {
    swing.elapsed += delta;
    if (swing.elapsed >= SWING_COOLDOWN) {
      swing.phase = "idle";
      swing.elapsed = 0;
    }
  }
}

function check_swing_hit(state) {
  const { player, swing, dummy } = state;
  if (!is_swing_active(swing) || swing.has_hit || dummy.hp === 0) return;

  const hitbox = get_swing_hitbox(player);
  const is_hit = dummy.x >= hitbox.min_x && dummy.x <= hitbox.max_x && dummy.y >= hitbox.min_y && dummy.y <= hitbox.max_y;
  if (!is_hit) return;

  swing.has_hit = true;
  dummy.hp -= 1;
  dummy.hit_count += 1;
  dummy.flash_timer = DUMMY_HIT_FLASH;
  if (dummy.hp === 0) {
    dummy.respawn_timer = DUMMY_RESPAWN_DELAY;
  }
}

export function update_game_state(state, pressed_keys, delta_seconds) {
  const clamped_delta = Math.min(Math.max(delta_seconds, 0), MAX_DELTA_SECONDS);
  const player = state.player;

  advance_dummy_timers(state.dummy, clamped_delta);
  advance_swing(state.swing, clamped_delta);

  if (state.swing.phase === "swinging") {
    player.is_moving = false;
    player.walk_phase = 0;
  } else {
    const direction = compute_movement_vector(pressed_keys);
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

  check_swing_hit(state);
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

function draw_dummy(context, dummy, sprites) {
  const foot_x = Math.round(ROOM_LEFT + dummy.x);
  const foot_y = Math.round(ROOM_TOP + dummy.y * PROJECTION_Y);
  const shake = dummy.flash_timer > 0 ? Math.round(Math.sin(dummy.flash_timer * 90) * 4) : 0;

  const shadow_width = sprites.shadow.width * 4;
  const shadow_height = sprites.shadow.height * 4;
  context.imageSmoothingEnabled = false;
  context.drawImage(sprites.shadow, foot_x - Math.round(shadow_width / 2), foot_y - Math.round(shadow_height / 2), shadow_width, shadow_height);

  const sprite = dummy.hp === 0 ? sprites.dummy_broken : dummy.flash_timer > 0 ? sprites.dummy_flash : sprites.dummy;
  const width = sprite.width * 4;
  const height = sprite.height * 4;
  context.drawImage(sprite, foot_x - Math.round(width / 2) + shake, foot_y - height + 4, width, height);

  if (dummy.hp > 0) {
    const pip_width = 8;
    const pip_height = 4;
    const pip_gap = 2;
    const bar_width = dummy.max_hp * pip_width + (dummy.max_hp - 1) * pip_gap;
    const bar_x = foot_x - Math.round(bar_width / 2);
    const bar_y = foot_y - height - 8;

    context.fillStyle = "#14171f";
    context.fillRect(bar_x - 2, bar_y - 2, bar_width + 4, pip_height + 4);
    for (let i = 0; i < dummy.max_hp; i += 1) {
      context.fillStyle = i < dummy.hp ? "#d94a4a" : "#262b38";
      context.fillRect(bar_x + i * (pip_width + pip_gap), bar_y, pip_width, pip_height);
    }
  }
}

function get_hero_sprite(swing, sprites) {
  if (swing.phase !== "swinging") return sprites.hero;
  if (swing.elapsed < SWING_ACTIVE_START) return sprites.hero_swing[0];
  if (swing.elapsed < SWING_ACTIVE_END) return sprites.hero_swing[1];
  return sprites.hero_swing[2];
}

function draw_player(context, player, swing, sprites) {
  const foot_x = Math.round(ROOM_LEFT + player.x);
  const foot_y = Math.round(ROOM_TOP + player.y * PROJECTION_Y);
  const bob = player.is_moving ? Math.round(Math.abs(Math.sin(player.walk_phase)) * 4) : 0;

  const shadow_width = sprites.shadow.width * 4;
  const shadow_height = sprites.shadow.height * 4;
  context.imageSmoothingEnabled = false;
  context.drawImage(sprites.shadow, foot_x - Math.round(shadow_width / 2), foot_y - Math.round(shadow_height / 2), shadow_width, shadow_height);

  const hero_sprite = get_hero_sprite(swing, sprites);
  const hero_width = hero_sprite.width * 4;
  const hero_height = hero_sprite.height * 4;
  context.save();
  context.translate(foot_x, foot_y - bob);
  context.scale(player.facing, 1);
  context.imageSmoothingEnabled = false;
  // Body center sits around col 6.5 (26px at 4x); feet sit on row 15.
  context.drawImage(hero_sprite, -26, -hero_height + 4, hero_width, hero_height);

  if (is_swing_active(swing)) {
    const slash_width = sprites.slash.width * 4;
    const slash_height = sprites.slash.height * 4;
    context.drawImage(sprites.slash, 24, -60, slash_width, slash_height);
  }
  context.restore();
}

function draw_hud(context, dummy) {
  context.fillStyle = "#cfd6e4";
  context.font = "14px ui-monospace, SFMono-Regular, Menlo, monospace";
  context.fillText(`Hits: ${dummy.hit_count}`, 16, 26);
}

export function render_game(context, state, sprites) {
  context.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  context.fillStyle = "#14171f";
  context.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  draw_room(context, sprites);

  // 3/4 perspective Y-sort: lower Y renders behind higher Y
  if (state.dummy.y <= state.player.y) {
    draw_dummy(context, state.dummy, sprites);
    draw_player(context, state.player, state.swing, sprites);
  } else {
    draw_player(context, state.player, state.swing, sprites);
    draw_dummy(context, state.dummy, sprites);
  }

  draw_hud(context, state.dummy);
}
