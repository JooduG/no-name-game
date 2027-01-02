import {
  apply_hit,
  check_slash_hit,
  check_spin_hit,
  get_ability_duration,
  get_spin_radius,
  get_volley_shot_count,
  spawn_projectiles,
  type ShotAbility,
  type SlashAbility,
  type SpinAbility,
  type VolleyAbility,
} from "./combat.ts";
import { advance_slime, on_slime_damaged } from "./entities/slime/slime_ai.ts";
import {
  compute_movement_vector,
  get_active_basic_ability,
  get_active_charge_ability,
  reset_combat_round,
  switch_map,
  type ChargeState,
  type DummyState,
  type GameEvent,
  type GameState,
  type PlayerState,
  type RigState,
  type SwingState,
} from "./game_state.ts";
import { get_map, move_with_collision } from "./world/maps.ts";
import { ROOM_WORLD_HEIGHT, ROOM_WORLD_WIDTH, clamp_to_room } from "./world/world.ts";

const MAX_DELTA_SECONDS = 0.05;
const DUMMY_HIT_RADIUS = 20;

export function start_swing(state: GameState): boolean {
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

export function start_attack_hold(state: GameState): boolean {
  if (state.swing.phase !== "idle" || state.charge.phase !== "idle") return false;
  const charge_ability = get_active_charge_ability(state.rig);
  if (!charge_ability) {
    return start_swing(state);
  }
  state.charge.phase = "holding";
  state.charge.hold_elapsed = 0;
  state.charge.elapsed = 0;
  state.charge.radius = charge_ability.kind === "spin" ? charge_ability.min_radius : 0;
  state.charge.shot_count = 0;
  return true;
}

function begin_charge_active(charge: ChargeState, player: PlayerState, rig: RigState, events: GameEvent[]): void {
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

export function release_attack_hold(state: GameState): "swing" | "charge" | null {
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

export function cancel_attack_hold(state: GameState): void {
  const charge = state.charge;
  if (charge.phase === "holding" || charge.phase === "charging") {
    charge.phase = "idle";
    charge.hold_elapsed = 0;
    charge.elapsed = 0;
  }
}

function advance_dummy_timers(dummy: DummyState, delta: number, events: GameEvent[]): void {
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

function advance_swing(swing: SwingState, rig: RigState, delta: number): void {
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

function advance_charge(charge: ChargeState, player: PlayerState, rig: RigState, delta: number, events: GameEvent[]): void {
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

function advance_projectiles(state: GameState, delta: number): void {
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

function compute_move_speed_scale(
  state: GameState,
  basic_ability: SlashAbility | ShotAbility | null,
  charge_ability: SpinAbility | VolleyAbility | null,
): number {
  if (state.charge.phase === "charging" && charge_ability) {
    return charge_ability.windup?.move_speed_scale ?? 1;
  }
  if (state.charge.phase === "active" && charge_ability) {
    return charge_ability.active?.move_speed_scale ?? 1;
  }
  if (state.charge.phase === "recovery" && charge_ability) {
    return charge_ability.recovery?.move_speed_scale ?? 1;
  }
  if (state.swing.phase === "swinging" && basic_ability) {
    const windup = basic_ability.windup?.duration ?? 0;
    const active = basic_ability.active?.duration ?? 0;
    if (state.swing.elapsed < windup) return basic_ability.windup?.move_speed_scale ?? 1;
    if (state.swing.elapsed < windup + active) return basic_ability.active?.move_speed_scale ?? 1;
    return basic_ability.recovery?.move_speed_scale ?? 1;
  }
  return 1;
}

function resolve_combat_hits(
  state: GameState,
  basic_ability: SlashAbility | ShotAbility | null,
  charge_ability: SpinAbility | VolleyAbility | null,
): void {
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
}

export function update_game_state(state: GameState, pressed_keys: Set<string>, delta_seconds: number): void {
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
  const speed = player.def.speed * compute_move_speed_scale(state, basic_ability, charge_ability);

  player.is_moving = is_moving;
  if (player.flash_timer > 0) player.flash_timer = Math.max(0, player.flash_timer - clamped_delta);
  if (player.hurt_timer > 0) player.hurt_timer = Math.max(0, player.hurt_timer - clamped_delta);
  if (player.invuln_timer > 0) player.invuln_timer = Math.max(0, player.invuln_timer - clamped_delta);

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

  if (!active_map) clamp_to_room(player, player.def.radius);

  // No combat targets inside the house interior
  if (state.map_id === "mill_interior") {
    advance_projectiles(state, clamped_delta);
    return;
  }

  resolve_combat_hits(state, basic_ability, charge_ability);
  advance_projectiles(state, clamped_delta);
  advance_slime(state, clamped_delta, reset_combat_round);
}
