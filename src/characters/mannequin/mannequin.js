import { BASE_RIG, RIG_SHARED_SPRITES, compute_rig_pose as shared_compute_rig_pose } from "../rig/rig.js";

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

export function compute_rig_pose(player, swing, rig_state_or_charge, maybe_rig_state) {
  if (maybe_rig_state !== undefined) {
    return shared_compute_rig_pose(player, swing, rig_state_or_charge, maybe_rig_state);
  }
  return shared_compute_rig_pose(player, swing, null, rig_state_or_charge);
}
