import { get_ability, half_arc_radians } from "../../combat.js";
import draw_url from "./draw.png";
import draw_back_url from "./draw_back.png";
import hurt_url from "./hurt.png";
import idle_url from "./idle.png";
import idle_back_url from "./idle_back.png";
import release_url from "./release.png";
import walk_0_url from "./walk_0.png";
import walk_1_url from "./walk_1.png";
import walk_back_0_url from "./walk_back_0.png";
import walk_back_1_url from "./walk_back_1.png";

export const JULIEN = {
  id: "julien",
  name: "Julien",
  rig_loadout: { outfit: "julien", weapon: "bow" },
  hp: 10,
  speed: 240,
  scale: 1,
  anchor: { x: 0.5, y: 61 / 64 },
  radius: { x: 16, y: 12 },
  walk_cycle_duration: 0.6,
  hit_flash: 0.14,
  hurt_duration: 0.25,
  sprites: {
    idle: idle_url,
    idle_back: idle_back_url,
    walk: [walk_0_url, walk_1_url],
    walk_back: [walk_back_0_url, walk_back_1_url],
    hurt: hurt_url,
    draw: draw_url,
    draw_back: draw_back_url,
    release: release_url,
  },
  abilities: [
    {
      id: "basic_attack",
      kind: "shot",
      damage: 1,
      cooldown: 0.2,
      projectile: { speed: 480, range: 360 },
      windup: { duration: 0.15 },
      active: { duration: 0.1, move_speed_scale: 0.25 },
      recovery: { duration: 0.15 },
    },
    {
      id: "charge_attack",
      kind: "volley",
      damage: 1,
      cooldown: 0.6,
      hold_threshold: 0.25,
      projectile: { speed: 480, range: 360 },
      spread_degrees: 40,
      min_shots: 3,
      max_shots: 5,
      windup: {
        duration: 0.8,
        max_hold: 0.7,
        move_speed_scale: 0.5,
      },
      active: {
        duration: 0.1,
        move_speed_scale: 0.25,
      },
      recovery: {
        duration: 0.15,
        move_speed_scale: 0.25,
      },
    },
  ],
};

const JULIEN_CHARGE_ATTACK = get_ability(JULIEN, "charge_attack");

export function get_volley_shot_count(charge_elapsed, ability = JULIEN_CHARGE_ATTACK) {
  return charge_elapsed >= ability.windup.duration ? ability.max_shots : ability.min_shots;
}

export function get_volley_angles(aim_angle, count, spread_degrees = JULIEN_CHARGE_ATTACK.spread_degrees) {
  if (count <= 1) return [aim_angle];
  const half_spread = half_arc_radians(spread_degrees);
  const start = aim_angle - half_spread;
  const step = (half_spread * 2) / (count - 1);
  const angles = [];
  for (let i = 0; i < count; i += 1) {
    angles.push(start + step * i);
  }
  return angles;
}

export function spawn_projectiles(state, aim_angle, count, ability) {
  const angles = get_volley_angles(aim_angle, count, ability.spread_degrees);
  const volley = { hit_targets: new Set() };
  for (const angle of angles) {
    state.projectiles.push({
      x: state.player.x,
      y: state.player.y,
      vx: Math.cos(angle) * ability.projectile.speed,
      vy: Math.sin(angle) * ability.projectile.speed,
      angle,
      speed: ability.projectile.speed,
      distance_traveled: 0,
      max_range: ability.projectile.range,
      damage: ability.damage,
      volley,
    });
  }
}
