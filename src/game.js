import {
  apply_hit,
  check_slash_hit,
  check_spin_hit,
  get_ability,
  get_ability_duration,
  get_spin_radius,
  get_volley_shot_count,
  spawn_projectiles,
} from "./combat.js";
import { DUMMY, MANNEQUIN, SLIME } from "./entities/index.js";
import { get_slime_max_hp, get_slime_speed_scale } from "./entities/slime/slime.js";
import { DEFAULT_WEAPON_ID, WEAPONS, get_weapon } from "./entities/weapons/index.js";
import { get_map, move_with_collision } from "./world/maps.js";
import { ROOM_WORLD_HEIGHT, ROOM_WORLD_WIDTH, clamp_to_room } from "./world/world.js";

const MAX_DELTA_SECONDS = 0.05;
const DUMMY_HIT_RADIUS = 20;
export const DUMMY_X = 460;
export const DUMMY_Y = 256;
export const SLIME_START_X = 180;
export const SLIME_START_Y = 256;
export const PLAYER_INVULN_DURATION = 0.75;

const SAFE_CORNERS = [
  { x: 80, y: 80 },
  { x: ROOM_WORLD_WIDTH - 80, y: 80 },
  { x: 80, y: ROOM_WORLD_HEIGHT - 80 },
  { x: ROOM_WORLD_WIDTH - 80, y: ROOM_WORLD_HEIGHT - 80 },
];

export function get_active_basic_ability(rig) {
  return get_weapon(rig?.weapon).basic_attack;
}

export function get_active_charge_ability(rig) {
  return get_weapon(rig?.weapon).charge_attack;
}

export function create_game_state(player_def = MANNEQUIN, dummy = DUMMY, slime = SLIME, map_id = null) {
  const rig = { weapon: DEFAULT_WEAPON_ID, tunic_index: 0 };
  const charge_ability = get_active_charge_ability(rig);
  const active_map = map_id ? get_map(map_id) : null;
  const start_x = active_map ? active_map.spawn.x : ROOM_WORLD_WIDTH / 2;
  const start_y = active_map ? active_map.spawn.y : ROOM_WORLD_HEIGHT / 2;
  const dummy_x = active_map?.dummy_pos ? active_map.dummy_pos.x : DUMMY_X;
  const dummy_y = active_map?.dummy_pos ? active_map.dummy_pos.y : DUMMY_Y;
  const slime_x = active_map?.slime_pos ? active_map.slime_pos.x : SLIME_START_X;
  const slime_y = active_map?.slime_pos ? active_map.slime_pos.y : SLIME_START_Y;
  return {
    map_id,
    world_time: 0,
    portal_cooldown: 0,
    player: {
      def: player_def,
      x: start_x,
      y: start_y,
      hp: player_def.hp,
      max_hp: player_def.hp,
      facing: 1,
      is_facing_up: false,
      idle_time: 0,
      aim_angle: 0,
      walk_time: 0,
      walk_blend: 0,
      is_moving: false,
      hit_count: 0,
      flash_timer: 0,
      hurt_timer: 0,
      invuln_timer: 0,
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
      x: dummy_x,
      y: dummy_y,
      hp: dummy.hp,
      max_hp: dummy.hp,
      hit_count: 0,
      flash_timer: 0,
      respawn_timer: 0,
    },
    slime: {
      def: slime,
      x: slime_x,
      y: slime_y,
      hp: slime.hp,
      max_hp: slime.hp,
      level: 0,
      facing: 1,
      is_facing_up: false,
      hit_count: 0,
      flash_timer: 0,
      hurt_timer: 0,
      phase: "pause",
      phase_elapsed: 0,
      hop_vx: 0,
      hop_vy: 0,
      hop_height: 0,
      lunge_vx: 0,
      lunge_vy: 0,
      lunge_aim_angle: 0,
      lunge_has_hit: false,
      death_timer: 0,
      respawn_timer: 0,
    },
    rig,
    slime_enabled: !active_map,
    events: [],
    last_walk_step: -1,
  };
}

export function switch_map(state, target_map_id, target_x, target_y) {
  const next_map = get_map(target_map_id);
  state.map_id = next_map.id;
  state.player.x = target_x ?? next_map.spawn.x;
  state.player.y = target_y ?? next_map.spawn.y;
  state.projectiles.length = 0;
  state.portal_cooldown = 0.6;
  state.events.push({ type: "footstep", is_left: true });
}

export function drain_events(state) {
  return state.events.splice(0, state.events.length);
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

export function set_rig_weapon(state, weapon_id) {
  if (!WEAPONS[weapon_id]) return false;
  state.rig.weapon = weapon_id;
  const charge_ability = get_active_charge_ability(state.rig);
  state.swing.phase = "idle";
  state.swing.elapsed = 0;
  state.swing.has_hit = false;
  state.swing.hit_targets = new Set();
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
  return true;
}

export function toggle_slime(state) {
  state.slime_enabled = !state.slime_enabled;
  return state.slime_enabled;
}

export function cycle_rig_tunic(state) {
  const variants = state.player.def.rig?.tunic?.variants;
  if (!variants?.length) return false;
  state.rig.tunic_index = (state.rig.tunic_index + 1) % variants.length;
  return true;
}

export function start_swing(state) {
  if (state.swing.phase !== "idle" || state.charge.phase !== "idle") return false;
  const basic_ability = get_active_basic_ability(state.rig);
  if (!basic_ability) return false;
  state.swing.aim_angle = state.player.aim_angle;
  state.swing.phase = "swinging";
  state.swing.elapsed = 0;
  state.swing.has_hit = false;
  state.swing.hit_targets = new Set();
  if (basic_ability.kind === "slash") {
    state.events.push({ type: "sword_swing", volume: 1 });
  } else if (basic_ability.kind === "shot") {
    state.events.push({ type: "bow_draw", volume: 0.7 });
  }
  return true;
}

export function start_attack_hold(state) {
  if (state.swing.phase !== "idle" || state.charge.phase !== "idle") return false;
  const charge_ability = get_active_charge_ability(state.rig);
  if (!charge_ability) {
    return start_swing(state);
  }
  state.charge.phase = "holding";
  state.charge.hold_elapsed = 0;
  state.charge.elapsed = 0;
  state.charge.radius = charge_ability.min_radius ?? 0;
  state.charge.shot_count = 0;
  return true;
}

function begin_charge_active(charge, player, rig, events) {
  const charge_ability = get_active_charge_ability(rig);
  charge.release_radius = charge.radius;
  charge.release_aim_angle = player.aim_angle;
  charge.release_shot_count = charge.shot_count;
  charge.release_elapsed = 0;
  charge.has_hit = false;
  charge.hit_targets = new Set();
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
    begin_charge_active(charge, state.player, state.rig, state.events);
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

function advance_swing(swing, rig, delta) {
  const ability = get_active_basic_ability(rig);
  if (!ability) {
    swing.phase = "idle";
    swing.elapsed = 0;
    return;
  }
  if (swing.phase === "swinging") {
    swing.elapsed += delta;
    if (swing.elapsed >= get_ability_duration(ability)) {
      swing.phase = "cooldown";
      swing.elapsed = 0;
    }
  } else if (swing.phase === "cooldown") {
    const cooldown = ability.cooldown ?? 0;
    swing.elapsed += delta;
    if (swing.elapsed >= cooldown) {
      swing.phase = "idle";
      swing.elapsed = 0;
    }
  }
}

function advance_charge(charge, player, rig, delta, events) {
  const ability = get_active_charge_ability(rig);
  if (!ability) return;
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
      begin_charge_active(charge, player, rig, events);
    }
  } else if (charge.phase === "active") {
    charge.release_elapsed += delta;
    if (charge.release_elapsed >= ability.active.duration) {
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

function reset_combat_round(state) {
  const player = state.player;
  const slime = state.slime;
  const charge_ability = get_active_charge_ability(state.rig);
  player.x = ROOM_WORLD_WIDTH / 2;
  player.y = ROOM_WORLD_HEIGHT / 2;
  player.hp = player.max_hp;
  player.invuln_timer = 0;
  player.flash_timer = 0;
  player.hurt_timer = 0;
  player.walk_time = 0;
  player.walk_blend = 0;
  player.idle_time = 0;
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

  slime.x = SLIME_START_X;
  slime.y = SLIME_START_Y;
  slime.level = 0;
  slime.max_hp = slime.def.hp;
  slime.hp = slime.def.hp;
  slime.hit_count = 0;
  slime.flash_timer = 0;
  slime.hurt_timer = 0;
  slime.phase = "pause";
  slime.phase_elapsed = 0;
  slime.hop_vx = 0;
  slime.hop_vy = 0;
  slime.hop_height = 0;
  slime.lunge_vx = 0;
  slime.lunge_vy = 0;
  slime.lunge_has_hit = false;
  slime.death_timer = 0;
  slime.respawn_timer = 0;
}

function get_farthest_corner(player) {
  let best = SAFE_CORNERS[0];
  let best_dist = -1;
  for (const corner of SAFE_CORNERS) {
    const dist = Math.hypot(corner.x - player.x, corner.y - player.y);
    if (dist > best_dist) {
      best_dist = dist;
      best = corner;
    }
  }
  return best;
}

function on_slime_damaged(state, prev_hp) {
  if (!state.slime_enabled) return;
  const slime = state.slime;
  if (prev_hp > 0 && slime.hp === 0) {
    slime.phase = "dead";
    slime.hop_height = 0;
    slime.death_timer = slime.def.death_fade_duration;
    slime.respawn_timer = slime.def.respawn_delay;
    state.events.push({ type: "slime_death" });
  }
}

function advance_slime(state, delta) {
  const { slime, player } = state;
  if (!slime || !state.slime_enabled) return;
  if (slime.flash_timer > 0) {
    slime.flash_timer = Math.max(0, slime.flash_timer - delta);
  }
  if (slime.hurt_timer > 0) {
    slime.hurt_timer = Math.max(0, slime.hurt_timer - delta);
  }

  if (slime.phase === "dead") {
    if (slime.death_timer > 0) {
      slime.death_timer = Math.max(0, slime.death_timer - delta);
    }
    if (slime.respawn_timer > 0) {
      slime.respawn_timer -= delta;
      if (slime.respawn_timer <= 0) {
        const corner = get_farthest_corner(player);
        slime.level += 1;
        slime.max_hp = get_slime_max_hp(slime.level, slime.def);
        slime.hp = slime.max_hp;
        slime.x = corner.x;
        slime.y = corner.y;
        slime.hit_count = 0;
        slime.phase = "pause";
        slime.phase_elapsed = 0;
        slime.hop_height = 0;
        slime.lunge_has_hit = false;
        slime.death_timer = 0;
        slime.respawn_timer = 0;
        state.events.push({ type: "dummy_respawn" });
      }
    }
    return;
  }

  const hop = slime.def.hop;
  const lunge = get_ability(slime.def, "basic_attack");
  const speed_scale = get_slime_speed_scale(slime.level, slime.def);
  const dx = player.x - slime.x;
  const dy = player.y - slime.y;
  const dist = Math.hypot(dx, dy);

  slime.phase_elapsed += delta;

  if (slime.phase === "pause") {
    if (slime.phase_elapsed >= hop.pause_duration / speed_scale) {
      slime.phase_elapsed = 0;
      if (dist <= lunge.trigger_radius) {
        slime.lunge_aim_angle = Math.atan2(dy, dx);
        if (dx !== 0) slime.facing = dx < 0 ? -1 : 1;
        slime.is_facing_up = false;
        slime.phase = "telegraph";
      } else {
        slime.phase = "squash";
      }
    }
  } else if (slime.phase === "squash") {
    if (slime.phase_elapsed >= hop.squash_duration / speed_scale) {
      slime.phase_elapsed = 0;
      const dir_x = dist > 0 ? dx / dist : 1;
      const dir_y = dist > 0 ? dy / dist : 0;
      slime.hop_vx = dir_x * hop.speed * speed_scale;
      slime.hop_vy = dir_y * hop.speed * speed_scale;
      if (dx !== 0) slime.facing = dx < 0 ? -1 : 1;
      slime.is_facing_up = dist > 0 && dy < -0.35 * dist;
      slime.phase = "hop";
    }
  } else if (slime.phase === "hop") {
    slime.x += slime.hop_vx * delta;
    slime.y += slime.hop_vy * delta;
    const t = Math.min(Math.max(slime.phase_elapsed / hop.air_duration, 0), 1);
    slime.hop_height = Math.sin(Math.PI * t) * hop.arc_height;
    if (slime.phase_elapsed >= hop.air_duration) {
      slime.phase_elapsed = 0;
      slime.hop_height = 0;
      slime.phase = "land";
      state.events.push({ type: "slime_land" });
    }
  } else if (slime.phase === "land") {
    if (slime.phase_elapsed >= hop.land_duration / speed_scale) {
      slime.phase_elapsed = 0;
      slime.phase = "pause";
    }
  } else if (slime.phase === "telegraph") {
    if (slime.phase_elapsed >= lunge.windup.duration) {
      slime.phase_elapsed = 0;
      const lunge_speed = lunge.active.speed * speed_scale;
      slime.lunge_vx = Math.cos(slime.lunge_aim_angle) * lunge_speed;
      slime.lunge_vy = Math.sin(slime.lunge_aim_angle) * lunge_speed;
      slime.lunge_has_hit = false;
      slime.phase = "lunge";
    }
  } else if (slime.phase === "lunge") {
    slime.x += slime.lunge_vx * delta;
    slime.y += slime.lunge_vy * delta;
    if (!slime.lunge_has_hit && player.invuln_timer <= 0 && Math.hypot(player.x - slime.x, player.y - slime.y) <= lunge.hit_radius) {
      slime.lunge_has_hit = true;
      apply_hit(player, lunge.damage);
      player.invuln_timer = PLAYER_INVULN_DURATION;
      const kb_dx = player.x - slime.x;
      const kb_dy = player.y - slime.y;
      const kb_dist = Math.hypot(kb_dx, kb_dy);
      const kb_ux = kb_dist > 0 ? kb_dx / kb_dist : Math.cos(slime.lunge_aim_angle);
      const kb_uy = kb_dist > 0 ? kb_dy / kb_dist : Math.sin(slime.lunge_aim_angle);
      player.x += kb_ux * lunge.knockback_distance;
      player.y += kb_uy * lunge.knockback_distance;
      clamp_to_room(player, player.def.radius);
      state.events.push({ type: "player_hurt" });
      if (player.hp === 0) {
        reset_combat_round(state);
        return;
      }
    }
    if (slime.phase_elapsed >= lunge.active.duration) {
      slime.phase_elapsed = 0;
      slime.phase = "recovery";
    }
  } else if (slime.phase === "recovery") {
    if (slime.phase_elapsed >= lunge.recovery.duration / speed_scale) {
      slime.phase_elapsed = 0;
      slime.phase = "pause";
    }
  }

  const active_map = state.map_id ? get_map(state.map_id) : null;
  if (active_map) {
    clamp_to_room(slime, slime.def.radius, active_map);
  } else {
    clamp_to_room(slime, slime.def.radius);
  }
}

function advance_projectiles(state, delta) {
  const { projectiles, dummy, slime } = state;
  const active_map = state.map_id ? get_map(state.map_id) : null;
  const bound_w = active_map ? active_map.width : ROOM_WORLD_WIDTH;
  const bound_h = active_map ? active_map.height : ROOM_WORLD_HEIGHT;
  for (let i = projectiles.length - 1; i >= 0; i -= 1) {
    const projectile = projectiles[i];
    projectile.x += projectile.vx * delta;
    projectile.y += projectile.vy * delta;
    projectile.distance_traveled += projectile.speed * delta;

    if (projectile.distance_traveled >= projectile.max_range || projectile.x < 0 || projectile.x > bound_w || projectile.y < 0 || projectile.y > bound_h) {
      projectiles.splice(i, 1);
      continue;
    }

    if (state.map_id !== "mill_interior" && dummy.hp > 0 && Math.hypot(projectile.x - dummy.x, projectile.y - dummy.y) <= DUMMY_HIT_RADIUS) {
      if (!projectile.volley.hit_targets.has(dummy)) {
        projectile.volley.hit_targets.add(dummy);
        apply_hit(dummy, projectile.damage);
        state.events.push({ type: "arrow_hit" });
      }
      projectiles.splice(i, 1);
      continue;
    }

    if (
      state.slime_enabled &&
      slime &&
      slime.hp > 0 &&
      slime.phase !== "dead" &&
      Math.hypot(projectile.x - slime.x, projectile.y - slime.y) <= slime.def.hit_radius
    ) {
      if (!projectile.volley.hit_targets.has(slime)) {
        const prev_hp = slime.hp;
        projectile.volley.hit_targets.add(slime);
        apply_hit(slime, projectile.damage);
        on_slime_damaged(state, prev_hp);
        state.events.push({ type: "arrow_hit" });
      }
      projectiles.splice(i, 1);
    }
  }
}

export function update_game_state(state, pressed_keys, delta_seconds) {
  const clamped_delta = Math.min(Math.max(delta_seconds, 0), MAX_DELTA_SECONDS);
  const player = state.player;
  const basic_ability = get_active_basic_ability(state.rig);
  const charge_ability = get_active_charge_ability(state.rig);

  advance_dummy_timers(state.dummy, clamped_delta, state.events);
  advance_swing(state.swing, state.rig, clamped_delta);
  advance_charge(state.charge, player, state.rig, clamped_delta, state.events);

  const direction = compute_movement_vector(pressed_keys);
  const is_moving = direction.x !== 0 || direction.y !== 0;
  const is_swinging = state.swing.phase === "swinging";
  const is_charging = state.charge.phase === "charging";
  const is_releasing = state.charge.phase === "active" || state.charge.phase === "recovery";

  let speed_scale = 1;
  if (is_charging && charge_ability) {
    speed_scale = charge_ability.windup?.move_speed_scale ?? 1;
  } else if (state.charge.phase === "active" && charge_ability) {
    speed_scale = charge_ability.active?.move_speed_scale ?? 1;
  } else if (state.charge.phase === "recovery" && charge_ability) {
    speed_scale = charge_ability.recovery?.move_speed_scale ?? 1;
  } else if (is_swinging && basic_ability) {
    const windup = basic_ability.windup?.duration ?? 0;
    const active = basic_ability.active?.duration ?? 0;
    if (state.swing.elapsed < windup) {
      speed_scale = basic_ability.windup?.move_speed_scale ?? 1;
    } else if (state.swing.elapsed < windup + active) {
      speed_scale = basic_ability.active?.move_speed_scale ?? 1;
    } else {
      speed_scale = basic_ability.recovery?.move_speed_scale ?? 1;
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
  if (player.invuln_timer > 0) {
    player.invuln_timer = Math.max(0, player.invuln_timer - clamped_delta);
  }

  const blend_target = is_moving ? 1 : 0;
  player.walk_blend += (blend_target - player.walk_blend) * Math.min(1, clamped_delta * 14);

  const active_map = state.map_id ? get_map(state.map_id) : null;
  if (is_moving) {
    if (active_map) {
      move_with_collision(active_map, player, direction.x * speed * clamped_delta, direction.y * speed * clamped_delta, player.def.radius);
    } else {
      player.x += direction.x * speed * clamped_delta;
      player.y += direction.y * speed * clamped_delta;
    }
    player.walk_time += clamped_delta;
    player.idle_time = 0;
  } else {
    if (player.walk_blend < 0.02) {
      player.walk_blend = 0;
      player.walk_time = 0;
    }
    player.idle_time = is_swinging || is_charging || is_releasing ? 0 : player.idle_time + clamped_delta;
  }

  state.world_time = (state.world_time ?? 0) + clamped_delta;
  if (state.portal_cooldown > 0) {
    state.portal_cooldown = Math.max(0, state.portal_cooldown - clamped_delta);
  }
  if (active_map && state.portal_cooldown <= 0) {
    for (const portal of active_map.portals ?? []) {
      if (Math.hypot(player.x - portal.x, player.y - portal.y) <= portal.radius) {
        switch_map(state, portal.target_map, portal.target_x, portal.target_y);
        return;
      }
    }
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

  if (!active_map) {
    clamp_to_room(player, player.def.radius);
  }

  // No combat targets inside the house interior
  if (state.map_id === "mill_interior") {
    advance_projectiles(state, clamped_delta);
    return;
  }

  const prev_dummy_hits = state.dummy.hit_count;
  const prev_slime_hits = state.slime.hit_count;
  const prev_slime_hp = state.slime.hp;
  if (basic_ability?.kind === "shot") {
    if (state.swing.phase === "swinging" && state.swing.elapsed >= basic_ability.windup.duration && !state.swing.has_hit) {
      state.swing.has_hit = true;
      spawn_projectiles(state, state.swing.aim_angle, 1, basic_ability);
      state.events.push({ type: "arrow_release", volume: 1 });
    }
  } else if (basic_ability?.kind === "slash") {
    check_slash_hit(state, basic_ability);
    if (state.dummy.hit_count > prev_dummy_hits || state.slime.hit_count > prev_slime_hits) {
      state.events.push({ type: "dummy_hit", strength: 1 });
    }
    on_slime_damaged(state, prev_slime_hp);
  }

  const prev_spin_hits = state.dummy.hit_count;
  const prev_spin_slime_hits = state.slime.hit_count;
  const prev_spin_slime_hp = state.slime.hp;
  if (charge_ability?.kind === "volley") {
    if (state.charge.phase === "active" && !state.charge.has_hit) {
      state.charge.has_hit = true;
      spawn_projectiles(state, state.charge.release_aim_angle, state.charge.release_shot_count, charge_ability);
      state.events.push({ type: "arrow_release", volume: 1.1 });
    }
  } else if (charge_ability?.kind === "spin") {
    check_spin_hit(state, charge_ability);
    if (state.dummy.hit_count > prev_spin_hits || state.slime.hit_count > prev_spin_slime_hits) {
      state.events.push({ type: "dummy_hit", strength: 1.25 });
    }
    on_slime_damaged(state, prev_spin_slime_hp);
  }

  advance_projectiles(state, clamped_delta);
  advance_slime(state, clamped_delta);
}
