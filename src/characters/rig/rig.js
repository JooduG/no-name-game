import { get_active_window } from "../../combat.js";
import arm_back_url from "../mannequin/arm_back.png";
import arm_front_url from "../mannequin/arm_front.png";
import head_url from "../mannequin/head.png";
import leg_back_url from "../mannequin/leg_back.png";
import leg_front_url from "../mannequin/leg_front.png";
import torso_url from "../mannequin/torso.png";
import tunic_url from "../mannequin/tunic.png";
import cowen_arm_url from "./outfits/cowen/arm.png";
import cowen_head_url from "./outfits/cowen/head.png";
import cowen_leg_url from "./outfits/cowen/leg.png";
import cowen_torso_url from "./outfits/cowen/torso.png";
import julien_arm_url from "./outfits/julien/arm.png";
import julien_head_url from "./outfits/julien/head.png";
import julien_leg_url from "./outfits/julien/leg.png";
import julien_torso_url from "./outfits/julien/torso.png";
import bow_url from "./weapons/bow.png";
import greatsword_url from "./weapons/greatsword.png";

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
  cowen_head: cowen_head_url,
  cowen_torso: cowen_torso_url,
  cowen_arm: cowen_arm_url,
  cowen_leg: cowen_leg_url,
  julien_head: julien_head_url,
  julien_torso: julien_torso_url,
  julien_arm: julien_arm_url,
  julien_leg: julien_leg_url,
};

export const RIG_OUTFITS = {
  cowen: {
    id: "cowen",
    name: "Cowen",
    layers: {
      head: "cowen_head",
      torso: "cowen_torso",
      arm_back: "cowen_arm",
      arm_front: "cowen_arm",
      leg_back: "cowen_leg",
      leg_front: "cowen_leg",
    },
  },
  julien: {
    id: "julien",
    name: "Julien",
    layers: {
      head: "julien_head",
      torso: "julien_torso",
      arm_back: "julien_arm",
      arm_front: "julien_arm",
      leg_back: "julien_leg",
      leg_front: "julien_leg",
    },
  },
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
      active: { duration: 0.5, move_speed_scale: 0.25, telegraph_expand_scale: 1.15 },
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
  },
};

export const BASE_RIG = {
  parts: {
    leg_back: { sprite: "leg_back", pivot: { x: 32, y: 26 }, attach: { x: 4, y: -15 }, z_index: 1 },
    arm_back: { sprite: "arm_back", pivot: { x: 32, y: 25 }, attach: { x: 5, y: -29 }, z_index: 2 },
    torso: { sprite: "torso", pivot: { x: 32, y: 39 }, attach: { x: 0, y: -15 }, z_index: 3 },
    leg_front: { sprite: "leg_front", pivot: { x: 32, y: 26 }, attach: { x: -3, y: -15 }, z_index: 4 },
    head: { sprite: "head", pivot: { x: 32, y: 43 }, attach: { x: 0, y: -30 }, z_index: 5 },
    arm_front: { sprite: "arm_front", pivot: { x: 32, y: 25 }, attach: { x: -5, y: -29 }, z_index: 6 },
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
    walk_leg_amplitude: 0.65,
    walk_arm_amplitude: 0.55,
    walk_bob_amplitude: 2.5,
    idle_bob_speed: 3.0,
    idle_bob_amplitude: 1.5,
    idle_arm_sway: 0.08,
    hurt_recoil_angle: -0.25,
  },
};

function get_local_aim_angle(player) {
  const local_x = Math.cos(player.aim_angle) * player.facing;
  const local_y = Math.sin(player.aim_angle);
  const raw = Math.atan2(local_y, Math.max(0.05, local_x));
  return Math.min(Math.max(raw, -1.1), 1.1);
}

export function compute_rig_pose(player, swing, charge, rig_state) {
  const rig = player.def.rig ?? BASE_RIG;
  const anim = rig.animation;
  const weapon_id = player.def.rig_loadout?.weapon ?? rig_state?.weapon ?? "none";
  const weapon = RIG_WEAPONS[weapon_id] ?? RIG_WEAPONS.none;

  const is_moving = Boolean(player.is_moving);
  const cycle_duration = player.def.walk_cycle_duration ?? 0.6;
  const walk_phase = (player.walk_time / cycle_duration) * Math.PI * 2;
  const leg_swing = is_moving ? Math.sin(walk_phase) * anim.walk_leg_amplitude : 0;
  let bob = is_moving ? Math.abs(Math.sin(walk_phase)) * anim.walk_bob_amplitude : Math.sin(player.idle_time * anim.idle_bob_speed) * anim.idle_bob_amplitude;

  let arm_front_angle = is_moving
    ? -leg_swing * (anim.walk_arm_amplitude / anim.walk_leg_amplitude)
    : Math.sin(player.idle_time * anim.idle_bob_speed) * anim.idle_arm_sway;
  let arm_back_angle = -arm_front_angle;
  let weapon_angle = 0;
  let body_scale_x = 1;
  let torso_tilt = 0;

  if (weapon_id === "greatsword") {
    arm_front_angle = 0.25;
    arm_back_angle = 0.1;
    weapon_angle = 2.15;
    if (charge?.phase === "charging") {
      bob -= 1.5;
      torso_tilt = -0.18;
      arm_front_angle = 0.45;
      arm_back_angle = 0.25;
      weapon_angle = 2.15;
    } else if (charge?.phase === "active" || charge?.phase === "recovery") {
      const active_duration = 0.5;
      const spin_phase = (charge.release_elapsed / active_duration) * Math.PI * 2;
      body_scale_x = Math.cos(spin_phase) >= 0 ? 1 : -1;
      arm_front_angle = spin_phase - Math.PI / 2;
      arm_back_angle = spin_phase - Math.PI / 2 + 0.15;
      weapon_angle = Math.PI / 2;
    } else if (swing?.phase === "swinging" && weapon.ability) {
      const { start, end } = get_active_window(weapon.ability);
      if (swing.elapsed < start) {
        const t = swing.elapsed / Math.max(start, 0.001);
        arm_front_angle = 0.25 + (-2.25 - 0.25) * t;
        arm_back_angle = 0.1 + (-2.0 - 0.1) * t;
        weapon_angle = 2.15 + (-0.1 - 2.15) * t;
        torso_tilt = -0.12 * t;
      } else if (swing.elapsed < end) {
        const t = (swing.elapsed - start) / Math.max(end - start, 0.001);
        arm_front_angle = -2.25 + (0.35 - -2.25) * t;
        arm_back_angle = -2.0 + (0.2 - -2.0) * t;
        weapon_angle = -0.1 + (0.3 - -0.1) * t;
        torso_tilt = 0.14 * t;
      } else {
        const recovery = weapon.ability.recovery?.duration ?? 0.15;
        const t = Math.min(1, (swing.elapsed - end) / Math.max(recovery, 0.001));
        arm_front_angle = 0.35 + (0.25 - 0.35) * t;
        arm_back_angle = 0.2 + (0.1 - 0.2) * t;
        weapon_angle = 0.3 + (2.15 - 0.3) * t;
        torso_tilt = 0.14 * (1 - t);
      }
    }
  } else if (weapon_id === "bow") {
    const is_charging = charge?.phase === "charging";
    const is_releasing = charge?.phase === "active" || charge?.phase === "recovery";
    const is_drawing = is_charging || (swing?.phase === "swinging" && weapon.ability && swing.elapsed < weapon.ability.windup.duration);
    if (is_drawing || is_releasing || swing?.phase === "swinging") {
      const aim = get_local_aim_angle(player);
      const tremor = is_charging ? Math.sin(charge.elapsed * 42) * 0.03 : 0;
      arm_front_angle = aim - Math.PI / 2 + tremor;
      weapon_angle = Math.PI / 2;
      arm_back_angle = aim - Math.PI / 2 + (is_drawing ? 0.58 : 0.22);
      if (is_releasing) {
        arm_back_angle = aim - Math.PI / 2 + 0.85;
      }
    } else {
      arm_front_angle = -0.55;
      arm_back_angle = 0.2;
      weapon_angle = Math.PI / 2;
    }
  }

  const hurt_recoil = player.hurt_timer > 0 ? anim.hurt_recoil_angle : 0;

  return {
    bob,
    body_scale_x,
    parts: {
      leg_back: { x: rig.parts.leg_back.attach.x, y: rig.parts.leg_back.attach.y - bob * 0.1, angle: -leg_swing },
      arm_back: { x: rig.parts.arm_back.attach.x, y: rig.parts.arm_back.attach.y - bob, angle: arm_back_angle + hurt_recoil },
      torso: { x: rig.parts.torso.attach.x, y: rig.parts.torso.attach.y - bob, angle: torso_tilt + hurt_recoil },
      leg_front: { x: rig.parts.leg_front.attach.x, y: rig.parts.leg_front.attach.y - bob * 0.1, angle: leg_swing },
      head: { x: rig.parts.head.attach.x, y: rig.parts.head.attach.y - bob, angle: torso_tilt * 0.5 + hurt_recoil * 1.2 },
      arm_front: { x: rig.parts.arm_front.attach.x, y: rig.parts.arm_front.attach.y - bob, angle: arm_front_angle + hurt_recoil },
    },
    weapon: weapon.sprite ? { id: weapon.id, sprite: weapon.sprite, grip: weapon.grip, hand_offset: weapon.hand_offset, angle: weapon_angle } : null,
  };
}
