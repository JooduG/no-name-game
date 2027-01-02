import arm_back_url from "./arm_back.png";
import arm_front_url from "./arm_front.png";
import head_url from "./head.png";
import leg_back_url from "./leg_back.png";
import leg_front_url from "./leg_front.png";
import torso_url from "./torso.png";
import tunic_url from "./tunic.png";

export type RigPartId = "leg_back" | "arm_back" | "torso" | "leg_front" | "head" | "arm_front";

export interface RigPartDef {
  sprite: string;
  pivot: { x: number; y: number };
  attach: { x: number; y: number };
  z_index: number;
}

export interface TunicVariant {
  id: string;
  name: string;
  color: string | null;
}

export interface RigAnimationConfig {
  idle_bob_speed: number;
  idle_bob_amplitude: number;
  idle_arm_sway: number;
  hurt_recoil_angle: number;
}

export interface RigDef {
  parts: Record<RigPartId, RigPartDef>;
  tunic?: {
    sprite: string;
    attach_to: RigPartId;
    variants: TunicVariant[];
  };
  animation: RigAnimationConfig;
}

export interface CharacterDef {
  id: string;
  name: string;
  hp: number;
  speed: number;
  scale: number;
  anchor: { x: number; y: number };
  radius: { x: number; y: number };
  walk_cycle_duration: number;
  hit_flash: number;
  hurt_duration: number;
  sprites: Record<string, string>;
  rig: RigDef;
  abilities?: import("../../combat.ts").Ability[];
}

export interface MutablePose {
  pelvis_drop: number;
  torso_offset_x: number;
  torso_tilt: number;
  arm_front_angle: number;
  arm_back_angle: number;
  arm_front_offset: { x: number; y: number };
  arm_back_offset: { x: number; y: number };
  weapon_angle: number;
  body_scale_x: number;
}

export interface RigPlayerLike {
  def: {
    rig?: RigDef;
    walk_cycle_duration?: number;
  };
  is_moving?: boolean;
  walk_blend?: number;
  walk_time: number;
  idle_time: number;
  aim_angle: number;
  facing: number;
  hurt_timer: number;
}

export interface RigSwingLike {
  phase: string;
  elapsed: number;
}

export interface RigChargeLike {
  phase: string;
  elapsed: number;
  release_elapsed: number;
}

export interface WeaponFeelLike {
  leg_amplitude: number;
  bob_amplitude: number;
  stance_offset: number;
  torso_lean: number;
  arm_sway: number;
  base_crouch: number;
}

export interface WeaponPoseContext {
  player: RigPlayerLike;
  swing: RigSwingLike | null;
  charge: RigChargeLike | null;
  anim: RigAnimationConfig;
  feel: WeaponFeelLike;
  walk_phase: number;
  walk_blend: number;
  base_tilt: number;
}

export interface RigWeaponLike {
  id: string;
  sprite_url: string | null;
  attach_to?: RigPartId;
  grip?: { x: number; y: number };
  hand_offset?: { x: number; y: number };
  angle_offset?: number;
  feel: WeaponFeelLike;
  apply_pose?: (pose: MutablePose, context: WeaponPoseContext) => void;
}

export interface RigPartPose {
  x: number;
  y: number;
  angle: number;
}

export interface RigPose {
  bob: number;
  body_scale_x: number;
  parts: Record<RigPartId, RigPartPose>;
  weapon: {
    id: string;
    grip: { x: number; y: number };
    hand_offset: { x: number; y: number };
    angle: number;
  } | null;
}

export const BASE_RIG: RigDef = {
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
  animation: {
    idle_bob_speed: 2.8,
    idle_bob_amplitude: 1.0,
    idle_arm_sway: 0.06,
    hurt_recoil_angle: -0.25,
  },
};

export const MANNEQUIN: CharacterDef = {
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
    head: head_url,
    torso: torso_url,
    arm_back: arm_back_url,
    arm_front: arm_front_url,
    leg_back: leg_back_url,
    leg_front: leg_front_url,
    tunic: tunic_url,
  },
  rig: BASE_RIG,
};

export function clamp(v: number, min: number, max: number): number {
  return Math.min(Math.max(v, min), max);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function ease_out_quad(t: number): number {
  return 1 - (1 - t) * (1 - t);
}

export function ease_out_cubic(t: number): number {
  return 1 - (1 - t) ** 3;
}

export function ease_in_out_quad(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
}

export function get_local_aim_angle(player: { aim_angle: number; facing: number }): number {
  const local_x = Math.cos(player.aim_angle) * player.facing;
  const local_y = Math.sin(player.aim_angle);
  const raw = Math.atan2(local_y, Math.max(0.05, local_x));
  return clamp(raw, -1.1, 1.1);
}

// Rotate a torso-child attachment around the torso's hip pivot so head & arms never shear off
function attach_to_torso(
  hip_x: number,
  hip_y: number,
  torso_angle: number,
  part_attach: { x: number; y: number },
  torso_attach: { x: number; y: number },
): { x: number; y: number } {
  const lx = part_attach.x - torso_attach.x;
  const ly = part_attach.y - torso_attach.y;
  const c = Math.cos(torso_angle);
  const s = Math.sin(torso_angle);
  return { x: hip_x + lx * c - ly * s, y: hip_y + lx * s + ly * c };
}

function build_rig_parts(
  rig: RigDef,
  pose: MutablePose,
  feel: WeaponFeelLike,
  leg_swing: number,
  idle_breath: number,
  hurt_recoil: number,
): Record<RigPartId, RigPartPose> {
  const torso_angle = pose.torso_tilt + hurt_recoil;
  const stance = feel.stance_offset;

  const hip_x = rig.parts.torso.attach.x + pose.torso_offset_x;
  const hip_y = rig.parts.torso.attach.y + pose.pelvis_drop;
  const chest_hip_y = hip_y - idle_breath;

  const head_pos = attach_to_torso(hip_x, chest_hip_y, torso_angle, rig.parts.head.attach, rig.parts.torso.attach);
  const arm_front_pos = attach_to_torso(hip_x, chest_hip_y, torso_angle, rig.parts.arm_front.attach, rig.parts.torso.attach);
  const arm_back_pos = attach_to_torso(hip_x, chest_hip_y, torso_angle, rig.parts.arm_back.attach, rig.parts.torso.attach);

  return {
    leg_back: {
      x: rig.parts.leg_back.attach.x + stance + pose.torso_offset_x * 0.5,
      y: hip_y,
      angle: -leg_swing,
    },
    arm_back: {
      x: arm_back_pos.x + pose.arm_back_offset.x,
      y: arm_back_pos.y + pose.arm_back_offset.y,
      angle: pose.arm_back_angle + hurt_recoil,
    },
    torso: { x: hip_x, y: chest_hip_y, angle: torso_angle },
    leg_front: {
      x: rig.parts.leg_front.attach.x - stance + pose.torso_offset_x * 0.5,
      y: hip_y,
      angle: leg_swing,
    },
    head: {
      x: head_pos.x,
      y: head_pos.y,
      angle: pose.torso_tilt * 0.35 + hurt_recoil * 1.1,
    },
    arm_front: {
      x: arm_front_pos.x + pose.arm_front_offset.x,
      y: arm_front_pos.y + pose.arm_front_offset.y,
      angle: pose.arm_front_angle + hurt_recoil,
    },
  };
}

export function compute_rig_pose(player: RigPlayerLike, swing: RigSwingLike | null, charge: RigChargeLike | null, weapon: RigWeaponLike): RigPose {
  const rig = player.def.rig ?? BASE_RIG;
  const anim = rig.animation;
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

  const base_tilt = lerp(feel.torso_lean * 0.4, feel.torso_lean, walk_blend);
  const default_arm_front = -walk_sway + (1 - walk_blend) * Math.sin(player.idle_time * anim.idle_bob_speed) * anim.idle_arm_sway;

  const pose: MutablePose = {
    pelvis_drop: feel.base_crouch + stride_drop,
    torso_offset_x: 0,
    torso_tilt: base_tilt + Math.sin(walk_phase * 2) * 0.025 * walk_blend,
    arm_front_angle: default_arm_front,
    arm_back_angle: -default_arm_front,
    arm_front_offset: { x: 0, y: 0 },
    arm_back_offset: { x: 0, y: 0 },
    weapon_angle: weapon.angle_offset ?? 0,
    body_scale_x: 1,
  };

  weapon.apply_pose?.(pose, {
    player,
    swing,
    charge,
    anim,
    feel,
    walk_phase,
    walk_blend,
    base_tilt,
  });

  const hurt_recoil = player.hurt_timer > 0 ? anim.hurt_recoil_angle : 0;

  return {
    bob: -pose.pelvis_drop,
    body_scale_x: pose.body_scale_x,
    parts: build_rig_parts(rig, pose, feel, leg_swing, idle_breath, hurt_recoil),
    weapon:
      weapon.sprite_url && weapon.grip && weapon.hand_offset
        ? {
            id: weapon.id,
            grip: weapon.grip,
            hand_offset: weapon.hand_offset,
            angle: pose.weapon_angle,
          }
        : null,
  };
}
