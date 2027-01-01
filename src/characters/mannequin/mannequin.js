import { get_active_window } from "../../combat.js";
import arm_back_url from "./arm_back.png";
import arm_front_url from "./arm_front.png";
import bow_url from "./bow.png";
import greatsword_url from "./greatsword.png";
import head_url from "./head.png";
import leg_back_url from "./leg_back.png";
import leg_front_url from "./leg_front.png";
import torso_url from "./torso.png";
import tunic_url from "./tunic.png";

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
    head: head_url,
    torso: torso_url,
    arm_back: arm_back_url,
    arm_front: arm_front_url,
    leg_back: leg_back_url,
    leg_front: leg_front_url,
    greatsword: greatsword_url,
    bow: bow_url,
    tunic: tunic_url,
  },
  abilities: [],
  rig: {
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
    weapons: {
      greatsword: {
        id: "greatsword",
        name: "Greatsword",
        sprite: "greatsword",
        attach_to: "arm_front",
        grip: { x: 16, y: 32 },
        hand_offset: { x: 2, y: 12 },
        angle_offset: 0.45,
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
      },
      bow: {
        id: "bow",
        name: "Bow",
        sprite: "bow",
        attach_to: "arm_front",
        grip: { x: 32, y: 32 },
        hand_offset: { x: 2, y: 13 },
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
      },
      none: {
        id: "none",
        name: "Unarmed",
        sprite: null,
        ability: null,
      },
    },
    animation: {
      walk_leg_amplitude: 0.65,
      walk_arm_amplitude: 0.55,
      walk_bob_amplitude: 2.5,
      idle_bob_speed: 3.0,
      idle_bob_amplitude: 1.5,
      idle_arm_sway: 0.08,
      hurt_recoil_angle: -0.25,
    },
  },
};

function get_local_aim_angle(player) {
  const local_x = Math.cos(player.aim_angle) * player.facing;
  const local_y = Math.sin(player.aim_angle);
  const raw = Math.atan2(local_y, Math.max(0.05, local_x));
  return Math.min(Math.max(raw, -1.1), 1.1);
}

export function compute_rig_pose(player, swing, rig_state) {
  const rig = player.def.rig ?? MANNEQUIN.rig;
  const anim = rig.animation;
  const weapon_id = rig_state?.weapon ?? "none";
  const weapon = rig.weapons[weapon_id] ?? rig.weapons.none;

  const is_moving = Boolean(player.is_moving);
  const cycle_duration = player.def.walk_cycle_duration ?? 0.6;
  const walk_phase = (player.walk_time / cycle_duration) * Math.PI * 2;
  const leg_swing = is_moving ? Math.sin(walk_phase) * anim.walk_leg_amplitude : 0;
  const bob = is_moving ? Math.abs(Math.sin(walk_phase)) * anim.walk_bob_amplitude : Math.sin(player.idle_time * anim.idle_bob_speed) * anim.idle_bob_amplitude;

  let arm_front_angle = is_moving
    ? -leg_swing * (anim.walk_arm_amplitude / anim.walk_leg_amplitude)
    : Math.sin(player.idle_time * anim.idle_bob_speed) * anim.idle_arm_sway;
  let arm_back_angle = -arm_front_angle;
  let weapon_angle = 0;

  if (weapon_id === "greatsword") {
    arm_front_angle = -0.35;
    arm_back_angle = -0.55;
    weapon_angle = 0.75;
    if (swing?.phase === "swinging" && weapon.ability) {
      const { start, end } = get_active_window(weapon.ability);
      if (swing.elapsed < start) {
        const t = swing.elapsed / Math.max(start, 0.001);
        arm_front_angle = -0.35 - t * 1.45;
        arm_back_angle = -0.55 - t * 1.25;
        weapon_angle = 0.75 - t * 1.1;
      } else if (swing.elapsed < end) {
        const t = (swing.elapsed - start) / Math.max(end - start, 0.001);
        arm_front_angle = -1.8 + t * 2.5;
        arm_back_angle = -1.8 + t * 2.2;
        weapon_angle = -0.35 + t * 1.1;
      } else {
        const recovery = weapon.ability.recovery?.duration ?? 0.15;
        const t = Math.min(1, (swing.elapsed - end) / Math.max(recovery, 0.001));
        arm_front_angle = 0.7 * (1 - t) + -0.35 * t;
        arm_back_angle = 0.4 * (1 - t) + -0.55 * t;
        weapon_angle = 0.75;
      }
    }
  } else if (weapon_id === "bow") {
    const aim = get_local_aim_angle(player);
    arm_front_angle = aim - Math.PI / 2;
    weapon_angle = Math.PI / 2;
    const is_drawing = swing?.phase === "swinging" && weapon.ability && swing.elapsed < weapon.ability.windup.duration;
    arm_back_angle = aim - Math.PI / 2 + (is_drawing ? 0.55 : 0.25);
  }

  const hurt_recoil = player.hurt_timer > 0 ? anim.hurt_recoil_angle : 0;

  return {
    bob,
    parts: {
      leg_back: { x: rig.parts.leg_back.attach.x, y: rig.parts.leg_back.attach.y - bob * 0.1, angle: -leg_swing },
      arm_back: { x: rig.parts.arm_back.attach.x, y: rig.parts.arm_back.attach.y - bob, angle: arm_back_angle + hurt_recoil },
      torso: { x: rig.parts.torso.attach.x, y: rig.parts.torso.attach.y - bob, angle: hurt_recoil },
      leg_front: { x: rig.parts.leg_front.attach.x, y: rig.parts.leg_front.attach.y - bob * 0.1, angle: leg_swing },
      head: { x: rig.parts.head.attach.x, y: rig.parts.head.attach.y - bob, angle: hurt_recoil * 1.2 },
      arm_front: { x: rig.parts.arm_front.attach.x, y: rig.parts.arm_front.attach.y - bob, angle: arm_front_angle + hurt_recoil },
    },
    weapon: weapon.sprite ? { id: weapon.id, sprite: weapon.sprite, grip: weapon.grip, hand_offset: weapon.hand_offset, angle: weapon_angle } : null,
  };
}
