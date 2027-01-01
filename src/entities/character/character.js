import { get_active_window } from "../../combat.js";
import arm_back_url from "./arm_back.png";
import arm_front_url from "./arm_front.png";
import head_url from "./head.png";
import leg_back_url from "./leg_back.png";
import leg_front_url from "./leg_front.png";
import torso_url from "./torso.png";
import tunic_url from "./tunic.png";
import bow_url from "../weapons/bow.png";
import greatsword_url from "../weapons/greatsword.png";

export const RIG_SHARED_SPRITES = {
  head: head_url,
  torso: torso_url,
  arm_back: arm_back_url,
  arm_front: arm_front_url,
  leg_back: leg_back_url,
  leg_front: leg_front_url,
  tunic: tunic_url,
  greatsword: greatsword_url,
  bow: bow_url,
};

export const RIG_WEAPONS = {
  greatsword: {
    id: "greatsword",
    name: "Greatsword",
    sprite: "greatsword",
    attach_to: "arm_front",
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
    ability: {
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
    charge_ability: {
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
    },
  },
  bow: {
    id: "bow",
    name: "Bow",
    sprite: "bow",
    attach_to: "arm_front",
    grip: { x: 30, y: 32 },
    hand_offset: { x: 2, y: 20 },
    angle_offset: 0,
    feel: {
      leg_amplitude: 0.68,
      bob_amplitude: 2.0,
      stance_offset: 0,
      torso_lean: 0.03,
      arm_sway: 0.12,
      base_crouch: 0,
    },
    ability: {
      id: "basic_attack",
      kind: "shot",
      damage: 1,
      cooldown: 0.2,
      projectile: { speed: 480, range: 360 },
      windup: { duration: 0.15 },
      active: { duration: 0.1, move_speed_scale: 0.25 },
      recovery: { duration: 0.15 },
    },
    charge_ability: {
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
    },
  },
  none: {
    id: "none",
    name: "Unarmed",
    sprite: null,
    ability: null,
    feel: {
      leg_amplitude: 0.62,
      bob_amplitude: 2.2,
      stance_offset: 0,
      torso_lean: 0.04,
      arm_sway: 0.5,
      base_crouch: 0,
    },
  },
};

export const BASE_RIG = {
  parts: {
    leg_back: {
      sprite: "leg_back",
      pivot: { x: 32, y: 26 },
      attach: { x: 4, y: -15 },
      z_index: 1,
    },
    arm_back: {
      sprite: "arm_back",
      pivot: { x: 32, y: 25 },
      attach: { x: 5, y: -29 },
      z_index: 2,
    },
    torso: {
      sprite: "torso",
      pivot: { x: 32, y: 39 },
      attach: { x: 0, y: -15 },
      z_index: 3,
    },
    leg_front: {
      sprite: "leg_front",
      pivot: { x: 32, y: 26 },
      attach: { x: -3, y: -15 },
      z_index: 4,
    },
    head: {
      sprite: "head",
      pivot: { x: 32, y: 43 },
      attach: { x: 0, y: -30 },
      z_index: 5,
    },
    arm_front: {
      sprite: "arm_front",
      pivot: { x: 32, y: 25 },
      attach: { x: -5, y: -29 },
      z_index: 6,
    },
  },
  tunic: {
    sprite: "tunic",
    attach_to: "torso",
    variants: [
      { id: "crimson", name: "Crimson", color: "#c94242" },
      { id: "forest", name: "Forest", color: "#3b8a5a" },
      { id: "cobalt", name: "Cobalt", color: "#3d6bb3" },
      { id: "gold", name: "Gold", color: "#c99a32" },
      { id: "bare", name: "Bare", color: null },
    ],
  },
  weapons: RIG_WEAPONS,
  animation: {
    walk_leg_amplitude: 0.62,
    walk_arm_amplitude: 0.5,
    walk_bob_amplitude: 2.2,
    idle_bob_speed: 2.8,
    idle_bob_amplitude: 1.0,
    idle_arm_sway: 0.06,
    hurt_recoil_angle: -0.25,
  },
};

function clamp(v, min, max) {
  return Math.min(Math.max(v, min), max);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function ease_out_quad(t) {
  return 1 - (1 - t) * (1 - t);
}

function ease_out_cubic(t) {
  return 1 - (1 - t) ** 3;
}

function ease_in_out_quad(t) {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
}

function get_local_aim_angle(player) {
  const local_x = Math.cos(player.aim_angle) * player.facing;
  const local_y = Math.sin(player.aim_angle);
  const raw = Math.atan2(local_y, Math.max(0.05, local_x));
  return clamp(raw, -1.1, 1.1);
}

// Rotate a torso-child attachment around the torso's hip pivot so head & arms never shear off
function attach_to_torso(hip_x, hip_y, torso_angle, part_attach, torso_attach) {
  const lx = part_attach.x - torso_attach.x;
  const ly = part_attach.y - torso_attach.y;
  const c = Math.cos(torso_angle);
  const s = Math.sin(torso_angle);
  return { x: hip_x + lx * c - ly * s, y: hip_y + lx * s + ly * c };
}

export function compute_rig_pose(player, swing, charge_or_rig_state, maybe_rig_state) {
  const charge = maybe_rig_state !== undefined ? charge_or_rig_state : null;
  const rig_state = maybe_rig_state !== undefined ? maybe_rig_state : charge_or_rig_state;
  const rig = player.def.rig ?? BASE_RIG;
  const anim = rig.animation;
  const weapon_id = rig_state?.weapon ?? "none";
  const weapon = RIG_WEAPONS[weapon_id] ?? RIG_WEAPONS.none;
  const feel = weapon.feel;

  const is_moving = Boolean(player.is_moving);
  const walk_blend = player.walk_blend ?? (is_moving ? 1 : 0);
  const cycle_duration = player.def.walk_cycle_duration ?? 0.6;
  const walk_phase = (player.walk_time / cycle_duration) * Math.PI * 2;

  // Cosine-driven stride matches footstep timing (step 0 & 2) and drops hips when legs spread
  const leg_swing = Math.cos(walk_phase) * feel.leg_amplitude * walk_blend;
  const walk_sway = Math.cos(walk_phase) * feel.arm_sway * walk_blend;
  const stride_drop = Math.abs(Math.cos(walk_phase)) * feel.bob_amplitude * walk_blend;
  const idle_breath = (1 - walk_blend) * Math.sin(player.idle_time * anim.idle_bob_speed) * anim.idle_bob_amplitude;

  let pelvis_drop = feel.base_crouch + stride_drop;
  let torso_offset_x = 0;
  let arm_front_offset = { x: 0, y: 0 };
  let arm_back_offset = { x: 0, y: 0 };

  const base_tilt = lerp(feel.torso_lean * 0.4, feel.torso_lean, walk_blend);
  let torso_tilt = base_tilt + Math.sin(walk_phase * 2) * 0.025 * walk_blend;
  let arm_front_angle = -walk_sway + (1 - walk_blend) * Math.sin(player.idle_time * anim.idle_bob_speed) * anim.idle_arm_sway;
  let arm_back_angle = -arm_front_angle;
  let weapon_angle = 0;
  let body_scale_x = 1;

  if (weapon_id === "greatsword") {
    const drag_sway = Math.cos(walk_phase - 0.5) * feel.arm_sway * walk_blend + (1 - walk_blend) * Math.sin(player.idle_time * anim.idle_bob_speed) * 0.03;
    const idle_arm_f = 0.3 + drag_sway;
    const idle_arm_b = 0.12 + drag_sway * 0.7;
    const idle_wpn = 2.05 - drag_sway * 0.4;

    arm_front_angle = idle_arm_f;
    arm_back_angle = idle_arm_b;
    weapon_angle = idle_wpn;

    const charge_ability = weapon.charge_ability;
    const charge_windup = charge_ability?.windup?.duration ?? 0.8;
    const charge_active = charge_ability?.active?.duration ?? 0.5;
    const charge_recovery = charge_ability?.recovery?.duration ?? 0.15;

    if (charge?.phase === "charging") {
      const wind_t = clamp(charge.elapsed / Math.max(charge_windup, 0.001), 0, 1);
      const coil = ease_out_cubic(Math.min(1, wind_t * 1.4));
      const tremor = wind_t >= 1 ? Math.sin(charge.elapsed * 52) * 0.045 : Math.sin(charge.elapsed * 28) * 0.015 * wind_t;

      pelvis_drop += 2.5 * coil;
      torso_offset_x = -1.5 * coil;
      torso_tilt = lerp(base_tilt, -0.22, coil);
      arm_front_angle = lerp(0.3, 1.35, coil) + tremor;
      arm_back_angle = lerp(0.12, 1.1, coil) + tremor * 0.8;
      weapon_angle = lerp(2.05, 1.65, coil) - tremor * 0.5;
    } else if (charge?.phase === "active") {
      const u = clamp(charge.release_elapsed / Math.max(charge_active, 0.001), 0, 1);
      const spin_angle = u * Math.PI * 4; // 2 full horizontal turns
      const cos_s = Math.cos(spin_angle);

      body_scale_x = (cos_s >= 0 ? 1 : -1) * Math.max(0.3, Math.abs(cos_s));
      pelvis_drop += 2.0;
      torso_tilt = 0.18;
      arm_front_angle = -Math.PI / 2 + 0.15;
      arm_back_angle = -Math.PI / 2 + 0.35;
      weapon_angle = Math.PI / 2;
    } else if (charge?.phase === "recovery") {
      const u = clamp((charge.release_elapsed - charge_active) / Math.max(charge_recovery, 0.001), 0, 1);
      const e = ease_in_out_quad(u);

      body_scale_x = 1;
      pelvis_drop += 2.0 * (1 - e);
      torso_tilt = lerp(0.18, base_tilt, e);
      arm_front_angle = lerp(-Math.PI / 2 + 0.15, idle_arm_f, e);
      arm_back_angle = lerp(-Math.PI / 2 + 0.35, idle_arm_b, e);
      weapon_angle = lerp(Math.PI / 2, idle_wpn, e);
    } else if (swing?.phase === "swinging" && weapon.ability) {
      const { start, end } = get_active_window(weapon.ability);
      if (swing.elapsed < start) {
        // Heave blade up behind the back (no wrap-around through body)
        const e = ease_out_quad(clamp(swing.elapsed / Math.max(start, 0.001), 0, 1));
        pelvis_drop += 1.5 * e;
        torso_offset_x = -1.5 * e;
        torso_tilt = lerp(base_tilt, -0.18, e);
        arm_front_angle = lerp(0.3, 2.35, e);
        arm_back_angle = lerp(0.12, 2.15, e);
        weapon_angle = lerp(2.05, 1.25, e);
      } else if (swing.elapsed < end) {
        // Snap clockwise over the top into a heavy overhead cleave
        const e = ease_out_cubic(clamp((swing.elapsed - start) / Math.max(end - start, 0.001), 0, 1));
        pelvis_drop += lerp(1.5, 2.5, e);
        torso_offset_x = lerp(-1.5, 2.0, e);
        torso_tilt = lerp(-0.18, 0.22, e);
        arm_front_angle = lerp(2.35 - Math.PI * 2, -0.65, e);
        arm_back_angle = lerp(2.15 - Math.PI * 2, -0.5, e);
        weapon_angle = lerp(1.25, 1.85, e);
      } else {
        const recovery = weapon.ability.recovery?.duration ?? 0.15;
        const e = ease_in_out_quad(clamp((swing.elapsed - end) / Math.max(recovery, 0.001), 0, 1));
        pelvis_drop += 2.5 * (1 - e);
        torso_offset_x = 2.0 * (1 - e);
        torso_tilt = lerp(0.22, base_tilt, e);
        arm_front_angle = lerp(-0.65, idle_arm_f, e);
        arm_back_angle = lerp(-0.5, idle_arm_b, e);
        weapon_angle = lerp(1.85, idle_wpn, e);
      }
    }
  } else if (weapon_id === "bow") {
    const bow_bounce = Math.cos(walk_phase) * feel.arm_sway * walk_blend + (1 - walk_blend) * Math.sin(player.idle_time * anim.idle_bob_speed) * 0.03;
    const idle_arm_f = -0.75 + bow_bounce;
    const idle_arm_b = 0.25 - bow_bounce * 0.7;

    arm_front_angle = idle_arm_f;
    arm_back_angle = idle_arm_b;
    weapon_angle = Math.PI / 2;

    const charge_ability = weapon.charge_ability;
    const charge_windup = charge_ability?.windup?.duration ?? 0.8;
    const charge_release_total = (charge_ability?.active?.duration ?? 0.1) + (charge_ability?.recovery?.duration ?? 0.15);
    const basic_windup = weapon.ability?.windup?.duration ?? 0.15;
    const basic_release_total = (weapon.ability?.active?.duration ?? 0.1) + (weapon.ability?.recovery?.duration ?? 0.15);

    const is_charging = charge?.phase === "charging";
    const is_charge_release = charge?.phase === "active" || charge?.phase === "recovery";
    const is_basic_draw = swing?.phase === "swinging" && swing.elapsed < basic_windup;
    const is_basic_release = swing?.phase === "swinging" && swing.elapsed >= basic_windup;

    if (is_charging || is_basic_draw) {
      const aim = get_local_aim_angle(player);
      const raw_t = is_charging ? clamp(charge.elapsed / Math.max(charge_windup, 0.001), 0, 1) : clamp(swing.elapsed / Math.max(basic_windup, 0.001), 0, 1);
      const draw_t = ease_out_quad(raw_t);
      const tremor = is_charging && raw_t >= 1 ? Math.sin(charge.elapsed * 48) * 0.028 : 0;
      const pull = 2 + draw_t * 5;

      torso_tilt = aim * 0.1 - 0.08 * draw_t;
      arm_front_angle = aim - Math.PI / 2 + tremor;
      arm_back_angle = aim - Math.PI / 2 - 0.08;
      arm_back_offset = { x: -Math.cos(aim) * pull, y: -Math.sin(aim) * pull };
    } else if (is_charge_release || is_basic_release) {
      const aim = get_local_aim_angle(player);
      const u = is_charge_release
        ? clamp(charge.release_elapsed / Math.max(charge_release_total, 0.001), 0, 1)
        : clamp((swing.elapsed - basic_windup) / Math.max(basic_release_total, 0.001), 0, 1);
      const kick = Math.max(0, 1 - u * 2.2);
      const relax = ease_in_out_quad(u);
      const pull = lerp(7.5, 1.5, relax);

      torso_tilt = lerp(aim * 0.1 - 0.1 * kick, base_tilt, relax);
      arm_front_angle = lerp(aim - Math.PI / 2 - 0.12 * kick, idle_arm_f, relax * 0.35);
      arm_back_angle = lerp(aim - Math.PI / 2 + 0.15, idle_arm_b, relax * 0.45);
      arm_front_offset = {
        x: -Math.cos(aim) * (2.5 * kick),
        y: -Math.sin(aim) * (2.5 * kick),
      };
      arm_back_offset = { x: -Math.cos(aim) * pull, y: -Math.sin(aim) * pull };
    }
  }

  const hurt_recoil = player.hurt_timer > 0 ? anim.hurt_recoil_angle : 0;
  const torso_angle = torso_tilt + hurt_recoil;
  const stance = feel.stance_offset;

  const hip_x = rig.parts.torso.attach.x + torso_offset_x;
  const hip_y = rig.parts.torso.attach.y + pelvis_drop;
  const chest_hip_y = hip_y - idle_breath;

  const head_pos = attach_to_torso(hip_x, chest_hip_y, torso_angle, rig.parts.head.attach, rig.parts.torso.attach);
  const arm_front_pos = attach_to_torso(hip_x, chest_hip_y, torso_angle, rig.parts.arm_front.attach, rig.parts.torso.attach);
  const arm_back_pos = attach_to_torso(hip_x, chest_hip_y, torso_angle, rig.parts.arm_back.attach, rig.parts.torso.attach);

  return {
    bob: -pelvis_drop,
    body_scale_x,
    parts: {
      leg_back: {
        x: rig.parts.leg_back.attach.x + stance + torso_offset_x * 0.5,
        y: hip_y,
        angle: -leg_swing,
      },
      arm_back: {
        x: arm_back_pos.x + arm_back_offset.x,
        y: arm_back_pos.y + arm_back_offset.y,
        angle: arm_back_angle + hurt_recoil,
      },
      torso: { x: hip_x, y: chest_hip_y, angle: torso_angle },
      leg_front: {
        x: rig.parts.leg_front.attach.x - stance + torso_offset_x * 0.5,
        y: hip_y,
        angle: leg_swing,
      },
      head: {
        x: head_pos.x,
        y: head_pos.y,
        angle: torso_tilt * 0.35 + hurt_recoil * 1.1,
      },
      arm_front: {
        x: arm_front_pos.x + arm_front_offset.x,
        y: arm_front_pos.y + arm_front_offset.y,
        angle: arm_front_angle + hurt_recoil,
      },
    },
    weapon: weapon.sprite
      ? {
          id: weapon.id,
          sprite: weapon.sprite,
          grip: weapon.grip,
          hand_offset: weapon.hand_offset,
          angle: weapon_angle,
        }
      : null,
  };
}

export const MANNEQUIN = {
  id: "mannequin",
  name: "Mannequin",
  hp: 10,
  speed: 240,
  scale: 1,
  anchor: { x: 0.5, y: 61 / 64 },
  radius: { x: 16, y: 12 },
  walk_cycle_duration: 0.6,
  hit_flash: 0.14,
  hurt_duration: 0.25,
  sprites: {
    head: RIG_SHARED_SPRITES.head,
    torso: RIG_SHARED_SPRITES.torso,
    arm_back: RIG_SHARED_SPRITES.arm_back,
    arm_front: RIG_SHARED_SPRITES.arm_front,
    leg_back: RIG_SHARED_SPRITES.leg_back,
    leg_front: RIG_SHARED_SPRITES.leg_front,
    greatsword: RIG_SHARED_SPRITES.greatsword,
    bow: RIG_SHARED_SPRITES.bow,
    tunic: RIG_SHARED_SPRITES.tunic,
  },
  abilities: [],
  rig: BASE_RIG,
};
