import { apply_hit, get_ability, type CombatTarget, type LungeAbility } from "../../combat.ts";
import { get_map } from "../../world/maps.ts";
import { ROOM_WORLD_HEIGHT, ROOM_WORLD_WIDTH, clamp_to_room } from "../../world/world.ts";
import { get_slime_max_hp, get_slime_speed_scale, type SlimeDefinition, type SlimePhase } from "./slime.ts";

interface SlimeAiState {
  map_id: string | null;
  slime_enabled: boolean;
  events: Array<{ type: string }>;
  player: CombatTarget & {
    invuln_timer: number;
    def: {
      radius: { x: number; y: number };
      hit_flash?: number;
      hurt_duration?: number;
    };
  };
  slime: CombatTarget & {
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
  };
}

const PLAYER_INVULN_DURATION = 0.75;

const SAFE_CORNERS = [
  { x: 80, y: 80 },
  { x: ROOM_WORLD_WIDTH - 80, y: 80 },
  { x: 80, y: ROOM_WORLD_HEIGHT - 80 },
  { x: ROOM_WORLD_WIDTH - 80, y: ROOM_WORLD_HEIGHT - 80 },
];

function get_farthest_corner(player: { x: number; y: number }): { x: number; y: number } {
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

export function on_slime_damaged(state: Pick<SlimeAiState, "slime_enabled" | "slime" | "events">, prev_hp: number): void {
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

function advance_dead_slime(state: SlimeAiState, slime: SlimeAiState["slime"], player: SlimeAiState["player"], delta: number): void {
  if (slime.death_timer > 0) {
    slime.death_timer = Math.max(0, slime.death_timer - delta);
  }
  if (slime.respawn_timer <= 0) return;
  slime.respawn_timer -= delta;
  if (slime.respawn_timer > 0) return;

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

function apply_slime_lunge_hit<T extends SlimeAiState>(
  state: T,
  slime: SlimeAiState["slime"],
  player: SlimeAiState["player"],
  lunge: LungeAbility,
  on_player_death?: (state: T) => void,
): boolean {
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
    on_player_death?.(state);
    return true;
  }
  return false;
}

export function advance_slime<T extends SlimeAiState>(state: T, delta: number, on_player_death?: (state: T) => void): void {
  const { slime, player } = state;
  if (!slime || !state.slime_enabled) return;
  if (slime.flash_timer > 0) slime.flash_timer = Math.max(0, slime.flash_timer - delta);
  if (slime.hurt_timer > 0) slime.hurt_timer = Math.max(0, slime.hurt_timer - delta);

  if (slime.phase === "dead") {
    advance_dead_slime(state, slime, player, delta);
    return;
  }

  const hop = slime.def.hop;
  const lunge = get_ability(slime.def, "basic_attack") as LungeAbility | undefined;
  if (!lunge) return;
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
      if (apply_slime_lunge_hit(state, slime, player, lunge, on_player_death)) return;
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
  clamp_to_room(slime, slime.def.radius, active_map ?? undefined);
}
