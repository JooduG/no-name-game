import { apply_hit, get_ability, is_in_arc } from "../../combat.js";
import idle_back_url from "./idle_back.png";
import idle_url from "./idle.png";
import spin_0_url from "./spin_0.png";
import spin_1_url from "./spin_1.png";
import spin_2_url from "./spin_2.png";
import spin_3_url from "./spin_3.png";
import swing_0_url from "./swing_0.png";
import swing_1_url from "./swing_1.png";
import swing_2_url from "./swing_2.png";
import swing_3_url from "./swing_3.png";

export const HERO = {
  id: "hero",
  name: "Hero",
  hp: 10,
  speed: 240,
  scale: 1,
  anchor: { x: 0.5, y: 61 / 64 },
  radius: { x: 16, y: 12 },
  sprites: {
    idle: idle_url,
    idle_back: idle_back_url,
    swing_0: swing_0_url,
    swing_1: swing_1_url,
    swing_2: swing_2_url,
    swing_3: swing_3_url,
    spin: [spin_0_url, spin_1_url, spin_2_url, spin_3_url],
  },
  abilities: [
    {
      id: "swing",
      damage: 1,
      cooldown: 0.18,
      reach: 68,
      duration: 0.45,
      active_start: 0.16,
      active_end: 0.3,
      half_arc: (7 * Math.PI) / 36,
    },
    {
      id: "charge",
      damage: 1,
      cooldown: 0.6,
      hold_threshold: 0.25,
      min_radius: 40,
      max_radius: 120,
      grow_duration: 0.8,
      move_speed_scale: 0.5,
      release_duration: 0.5,
      release_frame_interval: 0.125,
      release_expand_scale: 1.15,
      release_move_speed_scale: 0.25,
    },
  ],
};

const HERO_SWING = get_ability(HERO, "swing");
const HERO_CHARGE = get_ability(HERO, "charge");

export function is_swing_active(swing, ability = HERO_SWING) {
  return swing.phase === "swinging" && swing.elapsed >= ability.active_start && swing.elapsed < ability.active_end;
}

export function compute_charge_radius(charge_elapsed, ability = HERO_CHARGE) {
  const t = Math.min(Math.max(charge_elapsed / ability.grow_duration, 0), 1);
  return ability.min_radius + (ability.max_radius - ability.min_radius) * t;
}

export function get_charge_release_frame(charge, frame_count = 4, ability = HERO_CHARGE) {
  const start = charge.release_base_facing < 0 ? 2 : 0;
  const step = Math.min(Math.floor(charge.release_elapsed / ability.release_frame_interval), frame_count - 1);
  return (start + step) % frame_count;
}

export function fire_charge_attack(state, radius) {
  const { player, dummy } = state;
  const ability = get_ability(player.def, "charge");
  if (!ability || dummy.hp === 0) return false;
  if (Math.hypot(dummy.x - player.x, dummy.y - player.y) > radius) return false;
  apply_hit(dummy, ability.damage);
  return true;
}

export function check_swing_hit(state) {
  const { player, swing, dummy } = state;
  const ability = get_ability(player.def, "swing");
  if (!ability || !is_swing_active(swing, ability) || swing.has_hit || dummy.hp === 0) return;
  if (!is_in_arc(player, swing.aim_angle, dummy, ability.reach, ability.half_arc)) return;

  swing.has_hit = true;
  apply_hit(dummy, ability.damage);
}
