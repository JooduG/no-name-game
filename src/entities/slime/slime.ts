import type { LungeAbility } from "../../combat.ts";
import back_url from "./slime_back.png";
import death_url from "./slime_death.png";
import hop_url from "./slime_hop.png";
import hurt_url from "./slime_hurt.png";
import idle_url from "./slime_idle.png";
import land_url from "./slime_land.png";
import lunge_url from "./slime_lunge.png";
import squash_url from "./slime_squash.png";
import telegraph_url from "./slime_telegraph.png";

export type SlimePhase = "pause" | "squash" | "hop" | "land" | "telegraph" | "lunge" | "recovery" | "dead";

export interface SlimeDefinition {
  id: string;
  name: string;
  hp: number;
  scale: number;
  anchor: { x: number; y: number };
  radius: { x: number; y: number };
  hit_radius: number;
  hit_flash: number;
  hurt_duration: number;
  death_fade_duration: number;
  respawn_delay: number;
  hop: {
    squash_duration: number;
    air_duration: number;
    land_duration: number;
    pause_duration: number;
    speed: number;
    arc_height: number;
  };
  escalation: {
    hp_per_kill: number;
    speed_scale_per_kill: number;
    max_speed_bonus: number;
  };
  sprites: {
    idle: string;
    squash: string;
    hop: string;
    land: string;
    hurt: string;
    telegraph: string;
    lunge: string;
    back: string;
    death: string;
  };
  abilities: LungeAbility[];
}

export const SLIME: SlimeDefinition = {
  id: "slime",
  name: "Slime",
  hp: 4,
  scale: 1,
  anchor: { x: 0.5, y: 61 / 64 },
  radius: { x: 18, y: 14 },
  hit_radius: 22,
  hit_flash: 0.14,
  hurt_duration: 0.22,
  death_fade_duration: 0.9,
  respawn_delay: 3.0,
  hop: {
    squash_duration: 0.18,
    air_duration: 0.32,
    land_duration: 0.14,
    pause_duration: 0.2,
    speed: 340,
    arc_height: 22,
  },
  escalation: {
    hp_per_kill: 1,
    speed_scale_per_kill: 0.1,
    max_speed_bonus: 0.6,
  },
  sprites: {
    idle: idle_url,
    squash: squash_url,
    hop: hop_url,
    land: land_url,
    hurt: hurt_url,
    telegraph: telegraph_url,
    lunge: lunge_url,
    back: back_url,
    death: death_url,
  },
  abilities: [
    {
      id: "basic_attack",
      kind: "lunge",
      damage: 1,
      trigger_radius: 78,
      hit_radius: 30,
      knockback_distance: 44,
      windup: { duration: 0.5 },
      active: { duration: 0.22, speed: 420 },
      recovery: { duration: 0.35 },
    },
  ],
};

export function get_slime_speed_scale(level: number, slime_def: SlimeDefinition = SLIME): number {
  return 1 + Math.min(level * slime_def.escalation.speed_scale_per_kill, slime_def.escalation.max_speed_bonus);
}

export function get_slime_max_hp(level: number, slime_def: SlimeDefinition = SLIME): number {
  return slime_def.hp + level * slime_def.escalation.hp_per_kill;
}
