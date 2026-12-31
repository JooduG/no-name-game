import { apply_hit, get_ability, get_active_window, half_arc_radians, is_in_arc } from "../../combat.js";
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

export const COWEN = {
  id: "cowen",
  name: "Cowen",
  hp: 10,
  speed: 240,
  scale: 1,
  anchor: { x: 0.5, y: 61 / 64 },
  radius: { x: 16, y: 12 },
  sprites: {
    idle: idle_url,
    idle_back: idle_back_url,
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
      hold_threshold: 0.25, // how long you hold before it counts as a charge instead of a quick swing
      min_radius: 40, // starting ring size when charge begins
      max_radius: 120, // biggest ring size at full charge
      windup: {
        duration: 0.8, // time to grow from min_radius to max_radius
        max_hold: 0.7, // max extra time at full charge before auto-release
        move_speed_scale: 0.5, // half speed while charging and holding
      },
      active: {
        duration: 0.5, // spin duration where enemies inside the ring take damage
        move_speed_scale: 0.25, // quarter speed during spin
        telegraph_expand_scale: 1.15, // visual-only ring pop during active (does not increase hitbox)
      },
      recovery: {
        duration: 0.15, // brief follow-through pause after the spin ends
        move_speed_scale: 0.25, // quarter speed during recovery
      },
    },
  ],
};

const COWEN_BASIC_ATTACK = get_ability(COWEN, "basic_attack");
const COWEN_CHARGE_ATTACK = get_ability(COWEN, "charge_attack");

export function is_basic_attack_active(swing, ability = COWEN_BASIC_ATTACK) {
  const { start, end } = get_active_window(ability);
  return swing.phase === "swinging" && swing.elapsed >= start && swing.elapsed < end;
}

export function compute_charge_attack_radius(charge_elapsed, ability = COWEN_CHARGE_ATTACK) {
  const t = Math.min(Math.max(charge_elapsed / ability.windup.duration, 0), 1);
  return ability.min_radius + (ability.max_radius - ability.min_radius) * t;
}

export function get_charge_attack_release_frame(charge, frame_count = COWEN.sprites.spin.length, ability = COWEN_CHARGE_ATTACK) {
  const start = charge.release_base_facing < 0 ? 2 : 0;
  const frame_interval = ability.active.duration / frame_count;
  const step = Math.min(Math.floor(charge.release_elapsed / frame_interval), frame_count - 1);
  return (start + step) % frame_count;
}

export function check_charge_attack_hit(state) {
  const { player, charge, dummy } = state;
  const ability = get_ability(player.def, "charge_attack");
  if (!ability || charge.phase !== "active" || charge.has_hit || dummy.hp === 0) return;
  if (Math.hypot(dummy.x - player.x, dummy.y - player.y) > charge.release_radius) return;

  charge.has_hit = true;
  apply_hit(dummy, ability.damage);
}

export function check_basic_attack_hit(state) {
  const { player, swing, dummy } = state;
  const ability = get_ability(player.def, "basic_attack");
  if (!ability || !is_basic_attack_active(swing, ability) || swing.has_hit || dummy.hp === 0) return;
  if (!is_in_arc(player, swing.aim_angle, dummy, ability.radius, half_arc_radians(ability.arc_degrees))) return;

  swing.has_hit = true;
  apply_hit(dummy, ability.damage);
}
