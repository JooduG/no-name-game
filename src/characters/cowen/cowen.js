import { apply_hit, get_ability, get_active_window, half_arc_radians, is_in_arc } from "../../combat.js";
import hurt_url from "./hurt.png";
import idle_url from "./idle.png";
import idle_back_url from "./idle_back.png";
import spin_0_url from "./spin_0.png";
import spin_1_url from "./spin_1.png";
import spin_2_url from "./spin_2.png";
import spin_3_url from "./spin_3.png";
import swing_0_url from "./swing_0.png";
import swing_1_url from "./swing_1.png";
import swing_2_url from "./swing_2.png";
import swing_3_url from "./swing_3.png";
import walk_0_url from "./walk_0.png";
import walk_1_url from "./walk_1.png";
import walk_back_0_url from "./walk_back_0.png";
import walk_back_1_url from "./walk_back_1.png";

export const COWEN = {
  id: "cowen",
  name: "Cowen",
  rig_loadout: { outfit: "cowen", weapon: "greatsword" },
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
    swing: [swing_0_url, swing_1_url, swing_2_url, swing_3_url],
    spin: [spin_0_url, spin_1_url, spin_2_url, spin_3_url],
  },
  abilities: [
    {
      id: "basic_attack",
      kind: "slash",
      damage: 1,
      cooldown: 0.2,
      radius: 68,
      arc_degrees: 70,
      windup: { duration: 0.15 },
      active: { duration: 0.15, move_speed_scale: 0.25 },
      recovery: { duration: 0.15 },
    },
    {
      id: "charge_attack",
      kind: "spin",
      damage: 1,
      cooldown: 0.6,
      hold_threshold: 0.25,
      min_radius: 40,
      max_radius: 120,
      windup: {
        duration: 0.8,
        max_hold: 0.7,
        move_speed_scale: 0.5,
      },
      active: {
        duration: 0.5,
        move_speed_scale: 0.25,
        telegraph_expand_scale: 1.15,
      },
      recovery: {
        duration: 0.15,
        move_speed_scale: 0.25,
      },
    },
  ],
};

const COWEN_BASIC_ATTACK = get_ability(COWEN, "basic_attack");
const COWEN_CHARGE_ATTACK = get_ability(COWEN, "charge_attack");

export function is_slash_active(swing, ability = COWEN_BASIC_ATTACK) {
  const { start, end } = get_active_window(ability);
  return swing.phase === "swinging" && swing.elapsed >= start && swing.elapsed < end;
}

export function check_slash_hit(state, ability_override = null) {
  const { player, swing, dummy, slime } = state;
  const ability = ability_override ?? get_ability(player.def, "basic_attack");
  if (!ability || !is_slash_active(swing, ability)) return;
  const half_arc = half_arc_radians(ability.arc_degrees);
  if (!swing.hit_targets) swing.hit_targets = new Set();

  if (dummy.hp > 0 && !swing.hit_targets.has(dummy) && is_in_arc(player, swing.aim_angle, dummy, ability.radius, half_arc)) {
    swing.hit_targets.add(dummy);
    swing.has_hit = true;
    apply_hit(dummy, ability.damage);
  }
  if (
    state.slime_enabled !== false &&
    slime &&
    slime.hp > 0 &&
    slime.phase !== "dead" &&
    !swing.hit_targets.has(slime) &&
    is_in_arc(player, swing.aim_angle, slime, ability.radius, half_arc)
  ) {
    swing.hit_targets.add(slime);
    swing.has_hit = true;
    apply_hit(slime, ability.damage);
  }
}

export function get_spin_radius(charge_elapsed, ability = COWEN_CHARGE_ATTACK) {
  const t = Math.min(Math.max(charge_elapsed / ability.windup.duration, 0), 1);
  return ability.min_radius + (ability.max_radius - ability.min_radius) * t;
}

export function get_spin_frame(charge, frame_count = COWEN.sprites.spin.length, ability = COWEN_CHARGE_ATTACK) {
  const start = charge.release_base_facing < 0 ? 2 : 0;
  const frame_interval = ability.active.duration / frame_count;
  const step = Math.min(Math.floor(charge.release_elapsed / frame_interval), frame_count - 1);
  return (start + step) % frame_count;
}

export function check_spin_hit(state) {
  const { player, charge, dummy, slime } = state;
  const ability = get_ability(player.def, "charge_attack");
  if (!ability || charge.phase !== "active") return;
  if (!charge.hit_targets) charge.hit_targets = new Set();

  if (dummy.hp > 0 && !charge.hit_targets.has(dummy) && Math.hypot(dummy.x - player.x, dummy.y - player.y) <= charge.release_radius) {
    charge.hit_targets.add(dummy);
    charge.has_hit = true;
    apply_hit(dummy, ability.damage);
  }
  if (
    state.slime_enabled !== false &&
    slime &&
    slime.hp > 0 &&
    slime.phase !== "dead" &&
    !charge.hit_targets.has(slime) &&
    Math.hypot(slime.x - player.x, slime.y - player.y) <= charge.release_radius
  ) {
    charge.hit_targets.add(slime);
    charge.has_hit = true;
    apply_hit(slime, ability.damage);
  }
}
