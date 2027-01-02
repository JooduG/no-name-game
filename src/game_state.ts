import type { CombatTarget, Projectile, ShotAbility, SlashAbility, SpinAbility, VolleyAbility } from "./combat.ts";
import type { CharacterDefinition } from "./entities/character/character.ts";
import type { DummyDefinition } from "./entities/dummy/dummy.ts";
import { DUMMY, MANNEQUIN, SLIME } from "./entities/index.ts";
import type { SlimeDefinition, SlimePhase } from "./entities/slime/slime.ts";
import { DEFAULT_WEAPON_ID, WEAPONS, get_weapon, type WeaponId } from "./entities/weapons/index.ts";
import { get_map } from "./world/maps.ts";
import { ROOM_WORLD_HEIGHT, ROOM_WORLD_WIDTH, type Point } from "./world/world.ts";

export type GameEvent =
  | { type: "sword_swing"; volume: number }
  | { type: "dummy_hit"; strength: number }
  | { type: "arrow_hit" }
  | { type: "player_hurt" }
  | { type: "footstep"; is_left: boolean }
  | { type: "dummy_respawn" }
  | { type: "bow_draw"; volume: number }
  | { type: "arrow_release"; volume: number }
  | { type: "slime_land" }
  | { type: "slime_death" };

export interface PlayerState extends CombatTarget {
  def: CharacterDefinition;
  max_hp: number;
  facing: number;
  is_facing_up: boolean;
  idle_time: number;
  aim_angle: number;
  walk_time: number;
  walk_blend: number;
  is_moving: boolean;
  hurt_timer: number;
  invuln_timer: number;
}

export interface SwingState {
  phase: "idle" | "swinging" | "cooldown";
  elapsed: number;
  has_hit: boolean;
  aim_angle: number;
  hit_targets?: Set<CombatTarget>;
}

export interface ChargeState {
  phase: "idle" | "holding" | "charging" | "active" | "recovery" | "cooldown";
  hold_elapsed: number;
  elapsed: number;
  radius: number;
  shot_count: number;
  cooldown: number;
  release_elapsed: number;
  release_radius: number;
  release_aim_angle: number;
  release_shot_count: number;
  release_base_facing: number;
  has_hit: boolean;
  hit_targets?: Set<CombatTarget>;
}

export interface DummyState extends CombatTarget {
  def: DummyDefinition;
  max_hp: number;
  respawn_timer: number;
}

export interface SlimeState extends CombatTarget {
  def: SlimeDefinition;
  max_hp: number;
  level: number;
  facing: number;
  is_facing_up: boolean;
  hurt_timer: number;
  phase: SlimePhase;
  phase_elapsed: number;
  hop_vx: number;
  hop_vy: number;
  hop_height: number;
  lunge_vx: number;
  lunge_vy: number;
  lunge_aim_angle: number;
  lunge_has_hit: boolean;
  death_timer: number;
  respawn_timer: number;
}

export interface RigState {
  weapon: WeaponId;
  tunic_index: number;
}

export interface GameState {
  map_id: string | null;
  world_time: number;
  portal_cooldown: number;
  player: PlayerState;
  swing: SwingState;
  charge: ChargeState;
  projectiles: Projectile[];
  dummy: DummyState;
  slime: SlimeState;
  rig: RigState;
  slime_enabled: boolean;
  events: GameEvent[];
  last_walk_step: number;
}

const DUMMY_X = 460;
const DUMMY_Y = 256;
const SLIME_START_X = 180;
const SLIME_START_Y = 256;

export function get_active_basic_ability(rig: RigState | undefined): SlashAbility | ShotAbility | null {
  return get_weapon(rig?.weapon).basic_attack;
}

export function get_active_charge_ability(rig: RigState | undefined): SpinAbility | VolleyAbility | null {
  return get_weapon(rig?.weapon).charge_attack;
}

export function create_game_state(
  player_def: CharacterDefinition = MANNEQUIN,
  dummy: DummyDefinition = DUMMY,
  slime: SlimeDefinition = SLIME,
  map_id: string | null = null,
): GameState {
  const rig: RigState = { weapon: DEFAULT_WEAPON_ID, tunic_index: 0 };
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
      radius: charge_ability?.kind === "spin" ? charge_ability.min_radius : 0,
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

export function switch_map(state: GameState, target_map_id: string, target_x?: number, target_y?: number): void {
  const next_map = get_map(target_map_id);
  state.map_id = next_map.id;
  state.player.x = target_x ?? next_map.spawn.x;
  state.player.y = target_y ?? next_map.spawn.y;
  state.projectiles.length = 0;
  state.portal_cooldown = 0.6;
  state.events.push({ type: "footstep", is_left: true });
}

export function drain_events(state: GameState): GameEvent[] {
  return state.events.splice(0, state.events.length);
}

export function update_aim(state: GameState, world_x: number, world_y: number): void {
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

function reset_attack_state(state: GameState, charge_ability: SpinAbility | VolleyAbility | null, reset_hit_targets = false): void {
  state.swing.phase = "idle";
  state.swing.elapsed = 0;
  state.swing.has_hit = false;
  if (reset_hit_targets) {
    state.swing.hit_targets = new Set();
  }
  state.charge.phase = "idle";
  state.charge.hold_elapsed = 0;
  state.charge.elapsed = 0;
  state.charge.radius = charge_ability?.kind === "spin" ? charge_ability.min_radius : 0;
  state.charge.shot_count = 0;
  state.charge.cooldown = 0;
  state.charge.release_elapsed = 0;
  state.charge.release_radius = 0;
  state.charge.release_shot_count = 0;
  state.charge.has_hit = false;
}

export function reset_combat_round(state: GameState): void {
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

export function set_rig_weapon(state: GameState, weapon_id: WeaponId): boolean {
  if (!WEAPONS[weapon_id]) return false;
  state.rig.weapon = weapon_id;
  reset_attack_state(state, get_active_charge_ability(state.rig), true);
  return true;
}

export function toggle_slime(state: GameState): boolean {
  state.slime_enabled = !state.slime_enabled;
  return state.slime_enabled;
}

export function cycle_rig_tunic(state: GameState): boolean {
  const variants = state.player.def.rig?.tunic?.variants;
  if (!variants?.length) return false;
  state.rig.tunic_index = (state.rig.tunic_index + 1) % variants.length;
  return true;
}

export function compute_movement_vector(pressed_keys: Set<string>): Point {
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
