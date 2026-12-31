import {
  CHARGE_COOLDOWN,
  CHARGE_HOLD_THRESHOLD,
  CHARGE_MIN_RADIUS,
  CHARGE_MOVE_SPEED_SCALE,
  CHARGE_RELEASE_FLASH_DURATION,
  SWING_DURATION,
  check_swing_hit,
  compute_charge_radius,
  fire_charge_attack,
  get_ability,
} from "./abilities.js";
import { DUMMY, HERO } from "./characters/index.js";
import { ROOM_WORLD_HEIGHT, ROOM_WORLD_WIDTH, clamp_to_room } from "./world.js";

const MAX_DELTA_SECONDS = 0.05;
export const DUMMY_X = 460;
export const DUMMY_Y = 256;

export function create_game_state(hero = HERO, dummy = DUMMY) {
  return {
    player: {
      def: hero,
      x: ROOM_WORLD_WIDTH / 2,
      y: ROOM_WORLD_HEIGHT / 2,
      hp: hero.hp,
      max_hp: hero.hp,
      facing: 1,
      is_facing_up: false,
      idle_time: 0,
      aim_angle: 0,
      walk_phase: 0,
      is_moving: false,
    },
    swing: { phase: "idle", elapsed: 0, has_hit: false, aim_angle: 0 },
    charge: {
      phase: "idle",
      hold_elapsed: 0,
      elapsed: 0,
      radius: CHARGE_MIN_RADIUS,
      cooldown: 0,
      flash_elapsed: 0,
      flash_radius: 0,
    },
    dummy: {
      def: dummy,
      x: DUMMY_X,
      y: DUMMY_Y,
      hp: dummy.hp,
      max_hp: dummy.hp,
      hit_count: 0,
      flash_timer: 0,
      respawn_timer: 0,
    },
  };
}

export function update_aim(state, world_x, world_y) {
  const dx = world_x - state.player.x;
  const dy = world_y - state.player.y;
  if (dx === 0 && dy === 0) return;

  state.player.aim_angle = Math.atan2(dy, dx);
  if (state.swing.phase !== "swinging") {
    if (dx !== 0) {
      state.player.facing = dx < 0 ? -1 : 1;
    }
    const angle = state.player.aim_angle;
    if (!state.player.is_facing_up && angle > -Math.PI * 0.8 && angle < -Math.PI * 0.2) {
      state.player.is_facing_up = true;
    } else if (state.player.is_facing_up && (angle <= -Math.PI * 0.85 || angle >= -Math.PI * 0.15)) {
      state.player.is_facing_up = false;
    }
  }
}

export function start_swing(state) {
  if (state.swing.phase !== "idle" || state.charge.phase !== "idle") return false;
  state.swing.aim_angle = state.player.aim_angle;
  state.swing.phase = "swinging";
  state.swing.elapsed = 0;
  state.swing.has_hit = false;
  return true;
}

export function start_attack_hold(state) {
  if (state.swing.phase !== "idle" || state.charge.phase !== "idle") return false;
  state.charge.phase = "holding";
  state.charge.hold_elapsed = 0;
  state.charge.elapsed = 0;
  state.charge.radius = CHARGE_MIN_RADIUS;
  return true;
}

export function release_attack_hold(state) {
  const charge = state.charge;
  if (charge.phase === "holding") {
    charge.phase = "idle";
    charge.hold_elapsed = 0;
    start_swing(state);
    return "swing";
  }
  if (charge.phase === "charging") {
    fire_charge_attack(state, charge.radius);
    charge.flash_radius = charge.radius;
    charge.flash_elapsed = CHARGE_RELEASE_FLASH_DURATION;
    charge.phase = "cooldown";
    charge.cooldown = CHARGE_COOLDOWN;
    charge.hold_elapsed = 0;
    charge.elapsed = 0;
    return "charge";
  }
  return null;
}

export function cancel_attack_hold(state) {
  const charge = state.charge;
  if (charge.phase === "holding" || charge.phase === "charging") {
    charge.phase = "idle";
    charge.hold_elapsed = 0;
    charge.elapsed = 0;
  }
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

function advance_swing(swing, player, delta) {
  if (swing.phase === "swinging") {
    swing.elapsed += delta;
    if (swing.elapsed >= SWING_DURATION) {
      swing.phase = "cooldown";
      swing.elapsed = 0;
    }
  } else if (swing.phase === "cooldown") {
    const cooldown = get_ability(player.def, "swing")?.cooldown ?? 0;
    swing.elapsed += delta;
    if (swing.elapsed >= cooldown) {
      swing.phase = "idle";
      swing.elapsed = 0;
    }
  }
}

function advance_charge(charge, delta) {
  if (charge.flash_elapsed > 0) {
    charge.flash_elapsed = Math.max(0, charge.flash_elapsed - delta);
  }
  if (charge.phase === "holding") {
    charge.hold_elapsed += delta;
    if (charge.hold_elapsed >= CHARGE_HOLD_THRESHOLD) {
      charge.phase = "charging";
      charge.elapsed = charge.hold_elapsed - CHARGE_HOLD_THRESHOLD;
      charge.radius = compute_charge_radius(charge.elapsed);
    }
  } else if (charge.phase === "charging") {
    charge.elapsed += delta;
    charge.radius = compute_charge_radius(charge.elapsed);
  } else if (charge.phase === "cooldown") {
    charge.cooldown -= delta;
    if (charge.cooldown <= 0) {
      charge.cooldown = 0;
      charge.phase = "idle";
    }
  }
}

export function update_game_state(state, pressed_keys, delta_seconds) {
  const clamped_delta = Math.min(Math.max(delta_seconds, 0), MAX_DELTA_SECONDS);
  const player = state.player;

  advance_dummy_timers(state.dummy, clamped_delta);
  advance_swing(state.swing, player, clamped_delta);
  advance_charge(state.charge, clamped_delta);

  if (state.swing.phase === "swinging") {
    player.is_moving = false;
    player.walk_phase = 0;
    player.idle_time = 0;
  } else {
    const direction = compute_movement_vector(pressed_keys);
    const is_moving = direction.x !== 0 || direction.y !== 0;
    const is_charging = state.charge.phase === "charging";
    const speed = player.def.speed * (is_charging ? CHARGE_MOVE_SPEED_SCALE : 1);

    player.is_moving = is_moving;

    if (is_moving) {
      player.x += direction.x * speed * clamped_delta;
      player.y += direction.y * speed * clamped_delta;
      player.walk_phase += clamped_delta * 10;
      player.idle_time = 0;
    } else {
      player.walk_phase = 0;
      player.idle_time = is_charging ? 0 : player.idle_time + clamped_delta;
    }

    clamp_to_room(player, player.def.radius);
  }

  check_swing_hit(state);
}
