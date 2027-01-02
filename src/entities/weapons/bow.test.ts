import { describe, expect, it } from "vite-plus/test";
import { get_volley_angles, get_volley_shot_count } from "../../combat.ts";
import { release_attack_hold, start_attack_hold, start_swing, update_game_state } from "../../game.ts";
import { create_game_state, set_rig_weapon, update_aim } from "../../game_state.ts";
import { ROOM_WORLD_WIDTH } from "../../world/world.ts";
import { DUMMY, MANNEQUIN } from "../index.ts";
import { WEAPONS } from "./index.ts";

function advance_time(state: Parameters<typeof update_game_state>[0], pressed_keys: Set<string>, seconds: number) {
  let remaining = seconds;
  while (remaining > 0) {
    const step = Math.min(remaining, 0.01);
    update_game_state(state, pressed_keys, step);
    remaining -= step;
  }
}

describe("bow and multishot", () => {
  const basic = WEAPONS.bow.basic_attack;
  const charge = WEAPONS.bow.charge_attack;

  it("fires one arrow projectile straight toward aim, hits dummy for 1 damage, and despawns", () => {
    const state = (() => {
      const s = create_game_state(MANNEQUIN, DUMMY);
      set_rig_weapon(s, "bow");
      return s;
    })();
    state.player.x = state.dummy.x - 100;
    state.player.y = state.dummy.y;
    update_aim(state, state.dummy.x, state.dummy.y);

    start_swing(state);
    advance_time(state, new Set(), basic.windup.duration + 0.01);
    expect(state.projectiles).toHaveLength(1);
    const arrow = state.projectiles[0];
    expect(arrow.vx).toBeCloseTo(basic.projectile.speed, 4);
    expect(arrow.vy).toBeCloseTo(0, 4);

    advance_time(state, new Set(), 0.3);
    expect(state.dummy.hit_count).toBe(1);
    expect(state.dummy.hp).toBe(DUMMY.hp - 1);
    expect(state.projectiles).toHaveLength(0);
  });

  it("despawns arrows at max_range and at room bounds", () => {
    const range_state = (() => {
      const s = create_game_state(MANNEQUIN, DUMMY);
      set_rig_weapon(s, "bow");
      return s;
    })();
    range_state.player.x = 100;
    range_state.player.y = 400;
    update_aim(range_state, 500, 400);
    start_swing(range_state);
    advance_time(range_state, new Set(), basic.windup.duration + 0.01);
    expect(range_state.projectiles).toHaveLength(1);
    advance_time(range_state, new Set(), basic.projectile.range / basic.projectile.speed + 0.05);
    expect(range_state.projectiles).toHaveLength(0);

    const bounds_state = (() => {
      const s = create_game_state(MANNEQUIN, DUMMY);
      set_rig_weapon(s, "bow");
      return s;
    })();
    bounds_state.player.x = ROOM_WORLD_WIDTH - 30;
    bounds_state.player.y = 400;
    update_aim(bounds_state, ROOM_WORLD_WIDTH + 100, 400);
    start_swing(bounds_state);
    advance_time(bounds_state, new Set(), basic.windup.duration + 0.01);
    expect(bounds_state.projectiles).toHaveLength(1);
    advance_time(bounds_state, new Set(), 0.2);
    expect(bounds_state.projectiles).toHaveLength(0);
  });

  it("scales multishot stage counts 1 -> 3 -> 5 and spreads arrows evenly around aim", () => {
    const quick = (() => {
      const s = create_game_state(MANNEQUIN, DUMMY);
      set_rig_weapon(s, "bow");
      return s;
    })();
    update_aim(quick, quick.player.x + 100, quick.player.y);
    start_attack_hold(quick);
    advance_time(quick, new Set(), charge.hold_threshold - 0.05);
    expect(release_attack_hold(quick)).toBe("swing");
    advance_time(quick, new Set(), basic.windup.duration + 0.01);
    expect(quick.projectiles).toHaveLength(1);

    const mid = (() => {
      const s = create_game_state(MANNEQUIN, DUMMY);
      set_rig_weapon(s, "bow");
      return s;
    })();
    update_aim(mid, mid.player.x + 100, mid.player.y);
    start_attack_hold(mid);
    advance_time(mid, new Set(), charge.hold_threshold + 0.1);
    expect(mid.charge.shot_count).toBe(3);
    expect(get_volley_shot_count(0.1, charge)).toBe(3);
    expect(get_volley_angles(0, 3, 40)).toHaveLength(3);
    expect(release_attack_hold(mid)).toBe("charge");
    advance_time(mid, new Set(), 0.02);
    expect(mid.projectiles).toHaveLength(3);
    expect(mid.projectiles[1].angle).toBeCloseTo(0, 6);

    const full = (() => {
      const s = create_game_state(MANNEQUIN, DUMMY);
      set_rig_weapon(s, "bow");
      return s;
    })();
    update_aim(full, full.player.x + 100, full.player.y);
    start_attack_hold(full);
    advance_time(full, new Set(), charge.hold_threshold + charge.windup.duration + 0.05);
    expect(full.charge.shot_count).toBe(5);
    expect(get_volley_shot_count(charge.windup.duration, charge)).toBe(5);
    expect(get_volley_angles(0, 5, 40)).toHaveLength(5);
    expect(release_attack_hold(full)).toBe("charge");
    advance_time(full, new Set(), 0.02);
    expect(full.projectiles).toHaveLength(5);
    expect(full.projectiles[2].angle).toBeCloseTo(0, 6);
  });

  it("caps multishot volley at 1 hit per target and despawns extra arrows on contact", () => {
    const state = (() => {
      const s = create_game_state(MANNEQUIN, DUMMY);
      set_rig_weapon(s, "bow");
      return s;
    })();
    state.player.x = state.dummy.x - 10;
    state.player.y = state.dummy.y;
    update_aim(state, state.dummy.x, state.dummy.y);
    start_attack_hold(state);
    advance_time(state, new Set(), charge.hold_threshold + charge.windup.duration + 0.05);
    release_attack_hold(state);
    advance_time(state, new Set(), 0.05);
    expect(state.dummy.hit_count).toBe(1);
    expect(state.dummy.hp).toBe(DUMMY.hp - 1);
    expect(state.projectiles).toHaveLength(0);
  });
});
