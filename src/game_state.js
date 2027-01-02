import { DUMMY, MANNEQUIN, SLIME } from "./entities/index.js";
import { DEFAULT_WEAPON_ID, WEAPONS, get_weapon } from "./entities/weapons/index.js";
import { get_map } from "./world/maps.js";
import { ROOM_WORLD_HEIGHT, ROOM_WORLD_WIDTH } from "./world/world.js";

const DUMMY_X = 460;
const DUMMY_Y = 256;
const SLIME_START_X = 180;
const SLIME_START_Y = 256;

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

export function reset_attack_state(state, charge_ability, reset_hit_targets = false) {
  state.swing.phase = "idle";
  state.swing.elapsed = 0;
  state.swing.has_hit = false;
  if (reset_hit_targets) {
    state.swing.hit_targets = new Set();
  }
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
}

export function reset_combat_round(state) {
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
  reset_attack_state(state, charge_ability);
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

export function set_rig_weapon(state, weapon_id) {
  if (!WEAPONS[weapon_id]) return false;
  state.rig.weapon = weapon_id;
  reset_attack_state(state, get_active_charge_ability(state.rig), true);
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
