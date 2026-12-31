import { check_slash_hit, check_spin_hit, get_spin_radius } from "./characters/cowen/cowen.js";
import { COWEN, DUMMY } from "./characters/index.js";
import { get_volley_shot_count, spawn_projectiles } from "./characters/julien/julien.js";
import { apply_hit, get_ability, get_ability_duration } from "./combat.js";
import { ROOM_WORLD_HEIGHT, ROOM_WORLD_WIDTH, clamp_to_room } from "./world/world.js";

const MAX_DELTA_SECONDS = 0.05;
const DUMMY_HIT_RADIUS = 20;
export const DUMMY_X = 460;
export const DUMMY_Y = 256;

export function create_game_state(player_def = COWEN, dummy = DUMMY) {
  const charge_ability = get_ability(player_def, "charge_attack");
  return {
    player: {
      def: player_def,
      x: ROOM_WORLD_WIDTH / 2,
      y: ROOM_WORLD_HEIGHT / 2,
      hp: player_def.hp,
      max_hp: player_def.hp,
      facing: 1,
      is_facing_up: false,
      idle_time: 0,
      aim_angle: 0,
      walk_time: 0,
      is_moving: false,
      hit_count: 0,
      flash_timer: 0,
      hurt_timer: 0,
    },
    swing: { phase: "idle", elapsed: 0, has_hit: false, aim_angle: 0 },
    charge: {
      phase: "idle",
      hold_elapsed: 0,
      elapsed: 0,
      radius: charge_ability?.min_radius ?? 0,
      shot_count: 0,
      cooldown: 0,
      release_elapsed: 0,
      release_radius: 0,
      release_aim_angle: 0,
      release_shot_count: 0,
      release_base_facing: 1,
      has_hit: false,
    },
    projectiles: [],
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
    events: [],
    last_walk_step: -1,
  };
}

export function drain_events(state) {
  return state.events.splice(0, state.events.length);
}

export function switch_character(state, next_def) {
  const charge_ability = get_ability(next_def, "charge_attack");
  state.player.def = next_def;
  state.player.hp = next_def.hp;
  state.player.max_hp = next_def.hp;
  state.player.walk_time = 0;
  state.player.flash_timer = 0;
  state.player.hurt_timer = 0;
  state.swing.phase = "idle";
  state.swing.elapsed = 0;
  state.swing.has_hit = false;
  state.charge.phase = "idle";
  state.charge.hold_elapsed = 0;
  state.charge.elapsed = 0;
  state.charge.radius = charge_ability?.min_radius ?? 0;
  state.charge.shot_count = 0;
  state.charge.cooldown = 0;
  state.charge.release_elapsed = 0;
  state.charge.release_radius = 0;
  state.charge.release_shot_count = 0;
  state.charge.has_hit = false;
  state.projectiles.length = 0;
  state.last_walk_step = -1;
}

export function update_aim(state, world_x, world_y) {
  const dx = world_x - state.player.x;
  const dy = world_y - state.player.y;
  if (dx === 0 && dy === 0) return;

  state.player.aim_angle = Math.atan2(dy, dx);
  if (state.swing.phase !== "swinging" && state.charge.phase !== "active" && state.charge.phase !== "recovery") {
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
  const basic_ability = get_ability(state.player.def, "basic_attack");
  state.swing.aim_angle = state.player.aim_angle;
  state.swing.phase = "swinging";
  state.swing.elapsed = 0;
  state.swing.has_hit = false;
  if (basic_ability?.kind === "slash") {
    state.events.push({ type: "sword_swing", volume: 1 });
  } else if (basic_ability?.kind === "shot") {
    state.events.push({ type: "bow_draw", volume: 0.7 });
  }
  return true;
}

export function start_attack_hold(state) {
  if (state.swing.phase !== "idle" || state.charge.phase !== "idle") return false;
  const charge_ability = get_ability(state.player.def, "charge_attack");
  state.charge.phase = "holding";
  state.charge.hold_elapsed = 0;
  state.charge.elapsed = 0;
  state.charge.radius = charge_ability?.min_radius ?? 0;
  state.charge.shot_count = 0;
  return true;
}

function begin_charge_active(charge, player, events) {
  // lock in the ring size / volley shot count at release; damage happens during the active ticks
  const charge_ability = get_ability(player.def, "charge_attack");
  charge.release_radius = charge.radius;
  charge.release_aim_angle = player.aim_angle;
  charge.release_shot_count = charge.shot_count;
  charge.release_elapsed = 0;
  charge.has_hit = false;
  charge.release_base_facing = player.facing;
  charge.phase = "active";
  charge.cooldown = 0;
  charge.hold_elapsed = 0;
  charge.elapsed = 0;
  if (charge_ability?.kind === "spin") {
    events.push({ type: "sword_swing", volume: 1.15 });
  }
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
    begin_charge_active(charge, state.player, state.events);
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

function advance_dummy_timers(dummy, delta, events) {
  if (dummy.flash_timer > 0) {
    dummy.flash_timer = Math.max(0, dummy.flash_timer - delta);
  }
  if (dummy.hp === 0 && dummy.respawn_timer > 0) {
    dummy.respawn_timer -= delta;
    if (dummy.respawn_timer <= 0) {
      dummy.respawn_timer = 0;
      dummy.hp = dummy.max_hp;
      events.push({ type: "dummy_respawn" });
    }
  }
}

function advance_swing(swing, player, delta) {
  const ability = get_ability(player.def, "basic_attack");
  if (swing.phase === "swinging") {
    swing.elapsed += delta;
    if (swing.elapsed >= get_ability_duration(ability)) {
      swing.phase = "cooldown";
      swing.elapsed = 0;
    }
  } else if (swing.phase === "cooldown") {
    const cooldown = ability?.cooldown ?? 0;
    swing.elapsed += delta;
    if (swing.elapsed >= cooldown) {
      swing.phase = "idle";
      swing.elapsed = 0;
    }
  }
}

function advance_charge(charge, player, delta, events) {
  const ability = get_ability(player.def, "charge_attack");
  if (charge.phase === "holding") {
    charge.hold_elapsed += delta;
    if (charge.hold_elapsed >= ability.hold_threshold) {
      charge.phase = "charging";
      charge.elapsed = charge.hold_elapsed - ability.hold_threshold;
      if (ability.kind === "volley") {
        charge.shot_count = get_volley_shot_count(charge.elapsed, ability);
        events.push({ type: "bow_draw", volume: 1 });
      } else if (ability.kind === "spin") {
        charge.radius = get_spin_radius(charge.elapsed, ability);
      }
    }
  } else if (charge.phase === "charging") {
    charge.elapsed += delta;
    if (ability.kind === "volley") {
      charge.shot_count = get_volley_shot_count(charge.elapsed, ability);
    } else if (ability.kind === "spin") {
      charge.radius = get_spin_radius(charge.elapsed, ability);
    }
    if (ability.windup.max_hold !== undefined && charge.elapsed >= ability.windup.duration + ability.windup.max_hold) {
      begin_charge_active(charge, player, events);
    }
  } else if (charge.phase === "active") {
    charge.release_elapsed += delta;
    if (charge.release_elapsed >= ability.active.duration) {
      // keep release_elapsed running so the sprite holds its last active frame through recovery
      charge.phase = "recovery";
    }
  } else if (charge.phase === "recovery") {
    charge.release_elapsed += delta;
    if (charge.release_elapsed >= ability.active.duration + ability.recovery.duration) {
      charge.release_elapsed = 0;
      charge.cooldown = ability.cooldown;
      charge.phase = charge.cooldown > 0 ? "cooldown" : "idle";
    }
  } else if (charge.phase === "cooldown") {
    charge.cooldown -= delta;
    if (charge.cooldown <= 0) {
      charge.cooldown = 0;
      charge.phase = "idle";
    }
  }
}

function advance_projectiles(state, delta) {
  const { projectiles, dummy } = state;
  for (let i = projectiles.length - 1; i >= 0; i -= 1) {
    const projectile = projectiles[i];
    projectile.x += projectile.vx * delta;
    projectile.y += projectile.vy * delta;
    projectile.distance_traveled += projectile.speed * delta;

    if (
      projectile.distance_traveled >= projectile.max_range ||
      projectile.x < 0 ||
      projectile.x > ROOM_WORLD_WIDTH ||
      projectile.y < 0 ||
      projectile.y > ROOM_WORLD_HEIGHT
    ) {
      projectiles.splice(i, 1);
      continue;
    }

    if (dummy.hp > 0 && Math.hypot(projectile.x - dummy.x, projectile.y - dummy.y) <= DUMMY_HIT_RADIUS) {
      if (!projectile.volley.hit_targets.has(dummy)) {
        projectile.volley.hit_targets.add(dummy);
        apply_hit(dummy, projectile.damage);
        state.events.push({ type: "arrow_hit" });
      }
      projectiles.splice(i, 1);
    }
  }
}

export function update_game_state(state, pressed_keys, delta_seconds) {
  const clamped_delta = Math.min(Math.max(delta_seconds, 0), MAX_DELTA_SECONDS);
  const player = state.player;
  const charge_ability = get_ability(player.def, "charge_attack");

  advance_dummy_timers(state.dummy, clamped_delta, state.events);
  advance_swing(state.swing, player, clamped_delta);
  advance_charge(state.charge, player, clamped_delta, state.events);

  const direction = compute_movement_vector(pressed_keys);
  const is_moving = direction.x !== 0 || direction.y !== 0;
  const is_swinging = state.swing.phase === "swinging";
  const basic_ability = get_ability(player.def, "basic_attack");
  const is_charging = state.charge.phase === "charging";
  const is_releasing = state.charge.phase === "active" || state.charge.phase === "recovery";
  let speed_scale = 1;
  if (is_charging) {
    speed_scale = charge_ability.windup.move_speed_scale ?? 1;
  } else if (state.charge.phase === "active") {
    speed_scale = charge_ability.active.move_speed_scale ?? 1;
  } else if (state.charge.phase === "recovery") {
    speed_scale = charge_ability.recovery.move_speed_scale ?? 1;
  } else if (is_swinging) {
    if (state.swing.elapsed < basic_ability.windup.duration) {
      speed_scale = basic_ability.windup.move_speed_scale ?? 1;
    } else if (state.swing.elapsed < basic_ability.windup.duration + basic_ability.active.duration) {
      speed_scale = basic_ability.active.move_speed_scale ?? 1;
    } else {
      speed_scale = basic_ability.recovery.move_speed_scale ?? 1;
    }
  }
  const speed = player.def.speed * speed_scale;

  player.is_moving = is_moving;
  if (player.flash_timer > 0) {
    player.flash_timer = Math.max(0, player.flash_timer - clamped_delta);
  }
  if (player.hurt_timer > 0) {
    player.hurt_timer = Math.max(0, player.hurt_timer - clamped_delta);
  }

  if (is_moving) {
    player.x += direction.x * speed * clamped_delta;
    player.y += direction.y * speed * clamped_delta;
    player.walk_time += clamped_delta;
    player.idle_time = 0;
  } else {
    player.walk_time = 0;
    player.idle_time = is_swinging || is_charging || is_releasing ? 0 : player.idle_time + clamped_delta;
  }

  if (is_moving && !is_swinging && !is_charging && !is_releasing) {
    const step_interval = (player.def.walk_cycle_duration ?? 0.6) / 4;
    const step = Math.floor(player.walk_time / step_interval) % 4;
    if (step !== state.last_walk_step) {
      state.last_walk_step = step;
      if (step === 0) state.events.push({ type: "footstep", is_left: true });
      else if (step === 2) state.events.push({ type: "footstep", is_left: false });
    }
  } else {
    state.last_walk_step = -1;
  }

  clamp_to_room(player, player.def.radius);

  const prev_dummy_hits = state.dummy.hit_count;
  if (basic_ability?.kind === "shot") {
    if (state.swing.phase === "swinging" && state.swing.elapsed >= basic_ability.windup.duration && !state.swing.has_hit) {
      state.swing.has_hit = true;
      spawn_projectiles(state, state.swing.aim_angle, 1, basic_ability);
      state.events.push({ type: "arrow_release", volume: 1 });
    }
  } else if (basic_ability?.kind === "slash") {
    check_slash_hit(state);
    if (state.dummy.hit_count > prev_dummy_hits) {
      state.events.push({ type: "dummy_hit", strength: 1 });
    }
  }

  const prev_spin_hits = state.dummy.hit_count;
  if (charge_ability?.kind === "volley") {
    if (state.charge.phase === "active" && !state.charge.has_hit) {
      state.charge.has_hit = true;
      spawn_projectiles(state, state.charge.release_aim_angle, state.charge.release_shot_count, charge_ability);
      state.events.push({ type: "arrow_release", volume: 1.1 });
    }
  } else if (charge_ability?.kind === "spin") {
    check_spin_hit(state);
    if (state.dummy.hit_count > prev_spin_hits) {
      state.events.push({ type: "dummy_hit", strength: 1.25 });
    }
  }

  advance_projectiles(state, clamped_delta);
}
