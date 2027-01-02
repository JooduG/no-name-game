import type { ShotAbility, VolleyAbility } from "../../combat.ts";
import { clamp, ease_in_out_quad, ease_out_quad, get_local_aim_angle, lerp, type MutablePose, type WeaponPoseContext } from "../character/character.ts";
import bow_url from "./bow.png";

export const BOW = {
  id: "bow" as const,
  name: "Bow",
  sprite_url: bow_url,
  attach_to: "arm_front" as const,
  grip: { x: 30, y: 32 },
  hand_offset: { x: 2, y: 20 },
  angle_offset: Math.PI / 2,
  feel: {
    leg_amplitude: 0.68,
    bob_amplitude: 2.0,
    stance_offset: 0,
    torso_lean: 0.03,
    arm_sway: 0.12,
    base_crouch: 0,
  },
  basic_attack: {
    id: "basic_attack",
    kind: "shot",
    damage: 1,
    cooldown: 0.2,
    projectile: { speed: 480, range: 360 },
    windup: { duration: 0.15 },
    active: { duration: 0.1, move_speed_scale: 0.25 },
    recovery: { duration: 0.15 },
  } satisfies ShotAbility,
  charge_attack: {
    id: "charge_attack",
    kind: "volley",
    damage: 1,
    cooldown: 0.6,
    hold_threshold: 0.25,
    projectile: { speed: 480, range: 360 },
    spread_degrees: 40,
    min_shots: 3,
    max_shots: 5,
    windup: { duration: 0.8, max_hold: 0.7, move_speed_scale: 0.5 },
    active: { duration: 0.1, move_speed_scale: 0.25 },
    recovery: { duration: 0.15, move_speed_scale: 0.25 },
  } satisfies VolleyAbility,
  apply_pose(pose: MutablePose, { player, swing, charge, anim, feel, walk_phase, walk_blend, base_tilt }: WeaponPoseContext): void {
    const bow_bounce = Math.cos(walk_phase) * feel.arm_sway * walk_blend + (1 - walk_blend) * Math.sin(player.idle_time * anim.idle_bob_speed) * 0.03;
    const idle_arm_f = -0.75 + bow_bounce;
    const idle_arm_b = 0.25 - bow_bounce * 0.7;

    pose.arm_front_angle = idle_arm_f;
    pose.arm_back_angle = idle_arm_b;
    pose.weapon_angle = Math.PI / 2;

    const charge_ability = BOW.charge_attack;
    const basic_ability = BOW.basic_attack;
    const charge_windup = charge_ability.windup.duration;
    const charge_release_total = charge_ability.active.duration + charge_ability.recovery.duration;
    const basic_windup = basic_ability.windup.duration;
    const basic_release_total = basic_ability.active.duration + basic_ability.recovery.duration;

    const is_charging = charge?.phase === "charging";
    const is_charge_release = charge?.phase === "active" || charge?.phase === "recovery";
    const is_basic_draw = swing?.phase === "swinging" && swing.elapsed < basic_windup;
    const is_basic_release = swing?.phase === "swinging" && swing.elapsed >= basic_windup;

    if (is_charging || is_basic_draw) {
      const aim = get_local_aim_angle(player);
      const raw_t =
        is_charging && charge
          ? clamp(charge.elapsed / Math.max(charge_windup, 0.001), 0, 1)
          : clamp((swing?.elapsed ?? 0) / Math.max(basic_windup, 0.001), 0, 1);
      const draw_t = ease_out_quad(raw_t);
      const tremor = is_charging && charge && raw_t >= 1 ? Math.sin(charge.elapsed * 48) * 0.028 : 0;
      const pull = 2 + draw_t * 5;

      pose.torso_tilt = aim * 0.1 - 0.08 * draw_t;
      pose.arm_front_angle = aim - Math.PI / 2 + tremor;
      pose.arm_back_angle = aim - Math.PI / 2 - 0.08;
      pose.arm_back_offset = {
        x: -Math.cos(aim) * pull,
        y: -Math.sin(aim) * pull,
      };
    } else if (is_charge_release || is_basic_release) {
      const aim = get_local_aim_angle(player);
      const u =
        is_charge_release && charge
          ? clamp(charge.release_elapsed / Math.max(charge_release_total, 0.001), 0, 1)
          : clamp(((swing?.elapsed ?? 0) - basic_windup) / Math.max(basic_release_total, 0.001), 0, 1);
      const kick = Math.max(0, 1 - u * 2.2);
      const relax = ease_in_out_quad(u);
      const pull = lerp(7.5, 1.5, relax);

      pose.torso_tilt = lerp(aim * 0.1 - 0.1 * kick, base_tilt, relax);
      pose.arm_front_angle = lerp(aim - Math.PI / 2 - 0.12 * kick, idle_arm_f, relax * 0.35);
      pose.arm_back_angle = lerp(aim - Math.PI / 2 + 0.15, idle_arm_b, relax * 0.45);
      pose.arm_front_offset = {
        x: -Math.cos(aim) * (2.5 * kick),
        y: -Math.sin(aim) * (2.5 * kick),
      };
      pose.arm_back_offset = {
        x: -Math.cos(aim) * pull,
        y: -Math.sin(aim) * pull,
      };
    }
  },
};
