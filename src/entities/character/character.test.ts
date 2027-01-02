import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { start_swing, update_game_state } from "../../game.js";
import { create_game_state, cycle_rig_tunic, set_rig_weapon, update_aim } from "../../game_state.js";
import { DUMMY, MANNEQUIN, SLIME } from "../index.ts";
import { WEAPONS } from "../weapons/index.ts";
import { compute_rig_pose } from "./character.ts";

function advance_time(state: Parameters<typeof update_game_state>[0], pressed_keys: Set<string>, seconds: number) {
  let remaining = seconds;
  while (remaining > 0) {
    const step = Math.min(remaining, 0.01);
    update_game_state(state, pressed_keys, step);
    remaining -= step;
  }
}

describe("mannequin paper doll rig", () => {
  it("registers MANNEQUIN with 9 valid 64x64 RGBA PNGs", () => {
    const expected_paths = [
      path.resolve("src/entities/character/head.png"),
      path.resolve("src/entities/character/torso.png"),
      path.resolve("src/entities/character/arm_back.png"),
      path.resolve("src/entities/character/arm_front.png"),
      path.resolve("src/entities/character/leg_back.png"),
      path.resolve("src/entities/character/leg_front.png"),
      path.resolve("src/entities/character/tunic.png"),
      path.resolve("src/entities/weapons/greatsword.png"),
      path.resolve("src/entities/weapons/bow.png"),
    ];
    for (const full_path of expected_paths) {
      expect(fs.existsSync(full_path)).toBe(true);
      const buffer = fs.readFileSync(full_path);
      expect(buffer.readUInt32BE(16)).toBe(64);
      expect(buffer.readUInt32BE(20)).toBe(64);
      expect(buffer[25]).toBe(6);
    }
  });

  it("swaps weapon and tunic without resetting walk_time or idle_time", () => {
    const state = create_game_state(MANNEQUIN, DUMMY, SLIME);
    state.player.walk_time = 0.27;
    state.player.idle_time = 1.4;
    state.swing.phase = "swinging";
    state.swing.elapsed = 0.08;

    expect(set_rig_weapon(state, "bow")).toBe(true);
    expect(state.rig.weapon).toBe("bow");
    expect(state.swing.phase).toBe("idle");
    expect(state.player.walk_time).toBe(0.27);
    expect(state.player.idle_time).toBe(1.4);

    const start_tunic = state.rig.tunic_index;
    expect(cycle_rig_tunic(state)).toBe(true);
    expect(state.rig.tunic_index).toBe((start_tunic + 1) % (MANNEQUIN.rig.tunic?.variants.length ?? 1));
    expect(state.player.walk_time).toBe(0.27);
  });

  it("swings legs and arms opposite when unarmed and holds weapon pose while walking", () => {
    const state = create_game_state(MANNEQUIN, DUMMY, SLIME);
    state.player.is_moving = true;
    state.player.walk_blend = 1;
    state.player.walk_time = 0;

    set_rig_weapon(state, "none");
    const unarmed_pose = compute_rig_pose(state.player, state.swing, null, WEAPONS.none);
    expect(unarmed_pose.parts.leg_front.angle).toBeCloseTo(-unarmed_pose.parts.leg_back.angle, 5);
    expect(Math.sign(unarmed_pose.parts.arm_front.angle)).toBe(-Math.sign(unarmed_pose.parts.leg_front.angle));

    set_rig_weapon(state, "greatsword");
    const armed_pose = compute_rig_pose(state.player, state.swing, state.charge, WEAPONS.greatsword);
    expect(armed_pose.parts.leg_front.angle).toBeCloseTo(WEAPONS.greatsword.feel.leg_amplitude, 5);
    expect(armed_pose.weapon?.id).toBe("greatsword");
  });

  it("attacks dummy and slime with greatsword and bow, and ignores unarmed clicks", () => {
    const state = create_game_state(MANNEQUIN, DUMMY, SLIME);
    state.player.x = state.dummy.x - 45;
    state.player.y = state.dummy.y;
    update_aim(state, state.dummy.x, state.dummy.y);

    set_rig_weapon(state, "greatsword");
    expect(start_swing(state)).toBe(true);
    advance_time(state, new Set(), WEAPONS.greatsword.basic_attack.windup.duration + 0.05);
    expect(state.dummy.hit_count).toBe(1);

    set_rig_weapon(state, "bow");
    expect(start_swing(state)).toBe(true);
    advance_time(state, new Set(), WEAPONS.bow.basic_attack.windup.duration + 0.2);
    expect(state.dummy.hit_count).toBe(2);

    set_rig_weapon(state, "none");
    expect(start_swing(state)).toBe(false);
  });

  it("gives the bare mannequin weapon-specific walk feel for greatsword vs bow", () => {
    const state = create_game_state(MANNEQUIN, DUMMY, SLIME);
    state.player.is_moving = true;
    state.player.walk_blend = 1;
    state.player.walk_time = 0;

    set_rig_weapon(state, "greatsword");
    const sword_pose = compute_rig_pose(state.player, state.swing, state.charge, WEAPONS.greatsword);
    set_rig_weapon(state, "bow");
    const bow_pose = compute_rig_pose(state.player, state.swing, state.charge, WEAPONS.bow);

    expect(sword_pose.parts.torso.angle).toBeGreaterThan(bow_pose.parts.torso.angle);
    expect(Math.abs(sword_pose.parts.leg_front.angle)).toBeLessThan(Math.abs(bow_pose.parts.leg_front.angle));
    expect(sword_pose.parts.leg_back.x).toBeGreaterThan(bow_pose.parts.leg_back.x);

    state.rig.weapon = "greatsword";
    state.charge.phase = "active";
    state.charge.release_elapsed = 0.25;
    const spin_pose = compute_rig_pose(state.player, state.swing, state.charge, WEAPONS.greatsword);
    expect(spin_pose.body_scale_x).toBe(1);
    expect(spin_pose.parts.arm_front.angle + (spin_pose.weapon?.angle ?? 0)).toBeCloseTo(0.15, 4);
  });
});
