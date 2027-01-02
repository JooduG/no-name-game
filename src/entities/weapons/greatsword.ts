import { get_active_window, type SlashAbility, type SpinAbility } from "../../combat.ts";
import { clamp, ease_in_out_quad, ease_out_cubic, ease_out_quad, lerp, type MutablePose, type WeaponPoseContext } from "../character/character.ts";
import greatsword_url from "./greatsword.png";

export const GREATSWORD = {
  id: "greatsword" as const,
  name: "Greatsword",
  sprite_url: greatsword_url,
  attach_to: "arm_front" as const,
  grip: { x: 14, y: 32 },
  hand_offset: { x: 0, y: 13 },
  angle_offset: 0,
  feel: {
    leg_amplitude: 0.48,
    bob_amplitude: 2.6,
    stance_offset: 2,
    torso_lean: 0.12,
    arm_sway: 0.08,
    base_crouch: 1.5,
  },
  basic_attack: {
    id: "basic_attack",
    kind: "slash",
    damage: 1,
    cooldown: 0.2,
    radius: 68,
    arc_degrees: 70,
    windup: { duration: 0.15 },
    active: { duration: 0.15, move_speed_scale: 0.25 },
    recovery: { duration: 0.15 },
  } satisfies SlashAbility,
  charge_attack: {
    id: "charge_attack",
    kind: "spin",
    damage: 1,
    cooldown: 0.6,
    hold_threshold: 0.25,
    min_radius: 40,
    max_radius: 120,
    windup: { duration: 0.8, max_hold: 0.7, move_speed_scale: 0.5 },
    active: {
      duration: 0.5,
      move_speed_scale: 0.25,
      telegraph_expand_scale: 1.15,
    },
    recovery: { duration: 0.15, move_speed_scale: 0.25 },
  } satisfies SpinAbility,
  apply_pose(pose: MutablePose, { player, swing, charge, anim, feel, walk_phase, walk_blend, base_tilt }: WeaponPoseContext): void {
    const drag_sway = Math.cos(walk_phase - 0.5) * feel.arm_sway * walk_blend + (1 - walk_blend) * Math.sin(player.idle_time * anim.idle_bob_speed) * 0.03;
    const idle_arm_f = 0.3 + drag_sway;
    const idle_arm_b = 0.12 + drag_sway * 0.7;
    const idle_wpn = 2.05 - drag_sway * 0.4;

    pose.arm_front_angle = idle_arm_f;
    pose.arm_back_angle = idle_arm_b;
    pose.weapon_angle = idle_wpn;

    const charge_ability = GREATSWORD.charge_attack;
    const charge_windup = charge_ability.windup.duration;
    const charge_active = charge_ability.active.duration;
    const charge_recovery = charge_ability.recovery.duration;

    if (charge?.phase === "charging") {
      const wind_t = clamp(charge.elapsed / Math.max(charge_windup, 0.001), 0, 1);
      const coil = ease_out_cubic(Math.min(1, wind_t * 1.4));
      const tremor = wind_t >= 1 ? Math.sin(charge.elapsed * 52) * 0.045 : Math.sin(charge.elapsed * 28) * 0.015 * wind_t;

      pose.pelvis_drop += 2.5 * coil;
      pose.torso_offset_x = -1.5 * coil;
      pose.torso_tilt = lerp(base_tilt, -0.22, coil);
      pose.arm_front_angle = lerp(0.3, 1.35, coil) + tremor;
      pose.arm_back_angle = lerp(0.12, 1.1, coil) + tremor * 0.8;
      pose.weapon_angle = lerp(2.05, 1.65, coil) - tremor * 0.5;
    } else if (charge?.phase === "active") {
      const u = clamp(charge.release_elapsed / Math.max(charge_active, 0.001), 0, 1);
      const spin_angle = u * Math.PI * 4; // 2 full horizontal turns
      const cos_s = Math.cos(spin_angle);

      pose.body_scale_x = (cos_s >= 0 ? 1 : -1) * Math.max(0.3, Math.abs(cos_s));
      pose.pelvis_drop += 2.0;
      pose.torso_tilt = 0.18;
      pose.arm_front_angle = -Math.PI / 2 + 0.15;
      pose.arm_back_angle = -Math.PI / 2 + 0.35;
      pose.weapon_angle = Math.PI / 2;
    } else if (charge?.phase === "recovery") {
      const u = clamp((charge.release_elapsed - charge_active) / Math.max(charge_recovery, 0.001), 0, 1);
      const e = ease_in_out_quad(u);

      pose.body_scale_x = 1;
      pose.pelvis_drop += 2.0 * (1 - e);
      pose.torso_tilt = lerp(0.18, base_tilt, e);
      pose.arm_front_angle = lerp(-Math.PI / 2 + 0.15, idle_arm_f, e);
      pose.arm_back_angle = lerp(-Math.PI / 2 + 0.35, idle_arm_b, e);
      pose.weapon_angle = lerp(Math.PI / 2, idle_wpn, e);
    } else if (swing?.phase === "swinging") {
      const { start, end } = get_active_window(GREATSWORD.basic_attack);
      if (swing.elapsed < start) {
        const e = ease_out_quad(clamp(swing.elapsed / Math.max(start, 0.001), 0, 1));
        pose.pelvis_drop += 1.5 * e;
        pose.torso_offset_x = -1.5 * e;
        pose.torso_tilt = lerp(base_tilt, -0.18, e);
        pose.arm_front_angle = lerp(0.3, 2.35, e);
        pose.arm_back_angle = lerp(0.12, 2.15, e);
        pose.weapon_angle = lerp(2.05, 1.25, e);
      } else if (swing.elapsed < end) {
        const e = ease_out_cubic(clamp((swing.elapsed - start) / Math.max(end - start, 0.001), 0, 1));
        pose.pelvis_drop += lerp(1.5, 2.5, e);
        pose.torso_offset_x = lerp(-1.5, 2.0, e);
        pose.torso_tilt = lerp(-0.18, 0.22, e);
        pose.arm_front_angle = lerp(2.35 - Math.PI * 2, -0.65, e);
        pose.arm_back_angle = lerp(2.15 - Math.PI * 2, -0.5, e);
        pose.weapon_angle = lerp(1.25, 1.85, e);
      } else {
        const recovery = GREATSWORD.basic_attack.recovery.duration;
        const e = ease_in_out_quad(clamp((swing.elapsed - end) / Math.max(recovery, 0.001), 0, 1));
        pose.pelvis_drop += 2.5 * (1 - e);
        pose.torso_offset_x = 2.0 * (1 - e);
        pose.torso_tilt = lerp(0.22, base_tilt, e);
        pose.arm_front_angle = lerp(-0.65, idle_arm_f, e);
        pose.arm_back_angle = lerp(-0.5, idle_arm_b, e);
        pose.weapon_angle = lerp(1.85, idle_wpn, e);
      }
    }
  },
};
