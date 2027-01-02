import { describe, expect, it } from "vite-plus/test";
import { release_attack_hold, start_attack_hold, start_swing, update_game_state } from "../../game.ts";
import { create_game_state, update_aim } from "../../game_state.ts";
import { ROOM_WORLD_WIDTH } from "../../world/world.ts";
import { DUMMY } from "../index.ts";
import { WEAPONS } from "./index.ts";

const CHARGE_ATTACK = WEAPONS.greatsword.charge_attack;
const CHARGE_HOLD_THRESHOLD = CHARGE_ATTACK.hold_threshold;
const CHARGE_MIN_RADIUS = CHARGE_ATTACK.min_radius;
const CHARGE_MAX_RADIUS = CHARGE_ATTACK.max_radius;
const CHARGE_GROW_DURATION = CHARGE_ATTACK.windup.duration;
const CHARGE_MOVE_SPEED_SCALE = CHARGE_ATTACK.windup.move_speed_scale;
const CHARGE_COOLDOWN = CHARGE_ATTACK.cooldown;
const CHARGE_ACTIVE_DURATION = CHARGE_ATTACK.active.duration;
const CHARGE_RECOVERY_DURATION = CHARGE_ATTACK.recovery.duration;
const CHARGE_ACTIVE_MOVE_SPEED_SCALE = CHARGE_ATTACK.active.move_speed_scale;
const CHARGE_RECOVERY_MOVE_SPEED_SCALE = CHARGE_ATTACK.recovery.move_speed_scale;

function advance_time(state: Parameters<typeof update_game_state>[0], pressed_keys: Set<string>, seconds: number) {
  let remaining = seconds;
  while (remaining > 0) {
    const step = Math.min(remaining, 0.01);
    update_game_state(state, pressed_keys, step);
    remaining -= step;
  }
}

describe("hold-to-charge circle attack", () => {
  it("performs a normal swing when released before the hold threshold", () => {
    const state = create_game_state();
    expect(start_attack_hold(state)).toBe(true);
    advance_time(state, new Set(), CHARGE_HOLD_THRESHOLD - 0.05);
    expect(state.charge.phase).toBe("holding");

    expect(release_attack_hold(state)).toBe("swing");
    expect(state.charge.phase).toBe("idle");
    expect(state.swing.phase).toBe("swinging");
  });

  it("enters charging past the threshold, grows radius 40 to 120, and clamps", () => {
    const state = create_game_state();
    start_attack_hold(state);
    advance_time(state, new Set(), CHARGE_HOLD_THRESHOLD + 0.01);
    expect(state.charge.phase).toBe("charging");
    expect(state.charge.radius).toBeGreaterThanOrEqual(CHARGE_MIN_RADIUS);

    advance_time(state, new Set(), CHARGE_GROW_DURATION / 2);
    expect(state.charge.radius).toBeGreaterThan(75);
    expect(state.charge.radius).toBeLessThan(85);

    advance_time(state, new Set(), CHARGE_GROW_DURATION);
    expect(state.charge.radius).toBe(CHARGE_MAX_RADIUS);
  });

  it("auto-releases into active spin after windup + max_hold with full locked radius", () => {
    const state = create_game_state();
    const max_hold = CHARGE_ATTACK.windup.max_hold;
    expect(max_hold).toBe(0.7);

    start_attack_hold(state);
    advance_time(state, new Set(), CHARGE_HOLD_THRESHOLD + CHARGE_GROW_DURATION + 0.05);
    expect(state.charge.phase).toBe("charging");
    expect(state.charge.radius).toBe(CHARGE_MAX_RADIUS);

    // Grace window: still charging just before windup + max_hold
    advance_time(state, new Set(), max_hold - 0.1);
    expect(state.charge.phase).toBe("charging");

    // Past windup + max_hold: auto-releases into active
    advance_time(state, new Set(), 0.1);
    expect(state.charge.phase).toBe("active");
    expect(state.charge.release_radius).toBe(CHARGE_MAX_RADIUS);

    // Releasing the button afterwards is a no-op
    expect(release_attack_hold(state)).toBeNull();
  });

  it("halves movement speed while charging and keeps facing the mouse", () => {
    const normal = create_game_state();
    const charging = create_game_state();

    update_game_state(normal, new Set(["KeyD"]), 0.04);
    const normal_dx = normal.player.x - ROOM_WORLD_WIDTH / 2;

    start_attack_hold(charging);
    advance_time(charging, new Set(), CHARGE_HOLD_THRESHOLD + 0.01);
    const start_x = charging.player.x;
    update_aim(charging, charging.player.x - 100, charging.player.y);
    expect(charging.player.facing).toBe(-1);

    update_game_state(charging, new Set(["KeyD"]), 0.04);
    const charge_dx = charging.player.x - start_x;
    expect(charge_dx).toBeCloseTo(normal_dx * CHARGE_MOVE_SPEED_SCALE, 5);
  });

  it("damages dummy during active window once per charge and misses outside locked radius", () => {
    const hit_state = create_game_state();
    hit_state.player.x = hit_state.dummy.x - 50;
    hit_state.player.y = hit_state.dummy.y;
    start_attack_hold(hit_state);
    advance_time(hit_state, new Set(), CHARGE_HOLD_THRESHOLD + 0.25);
    expect(hit_state.dummy.hit_count).toBe(0);

    expect(release_attack_hold(hit_state)).toBe("charge");
    expect(hit_state.charge.phase).toBe("active");
    expect(hit_state.dummy.hit_count).toBe(0);

    advance_time(hit_state, new Set(), 0.05);
    expect(hit_state.dummy.hit_count).toBe(1);
    expect(hit_state.dummy.hp).toBe(DUMMY.hp - 1);
    expect(hit_state.dummy.flash_timer).toBeGreaterThan(0);

    advance_time(hit_state, new Set(), CHARGE_ACTIVE_DURATION);
    expect(hit_state.dummy.hit_count).toBe(1);

    const miss_state = create_game_state();
    miss_state.player.x = miss_state.dummy.x - 100;
    miss_state.player.y = miss_state.dummy.y;
    start_attack_hold(miss_state);
    advance_time(miss_state, new Set(), CHARGE_HOLD_THRESHOLD + 0.05);
    expect(miss_state.charge.radius).toBeLessThan(100);
    expect(release_attack_hold(miss_state)).toBe("charge");
    advance_time(miss_state, new Set(), CHARGE_ACTIVE_DURATION + 0.01);
    expect(miss_state.dummy.hit_count).toBe(0);
  });

  it("hits an enemy entering the locked radius mid-spin once", () => {
    const state = create_game_state();
    state.player.x = state.dummy.x - 130;
    state.player.y = state.dummy.y;
    start_attack_hold(state);
    advance_time(state, new Set(), CHARGE_HOLD_THRESHOLD + CHARGE_GROW_DURATION + 0.05);
    expect(state.charge.radius).toBe(CHARGE_MAX_RADIUS);

    release_attack_hold(state);
    advance_time(state, new Set(), 0.1);
    expect(state.dummy.hit_count).toBe(0);

    // Move dummy inside the locked radius mid-spin
    state.dummy.x = state.player.x + 80;
    advance_time(state, new Set(), 0.05);
    expect(state.dummy.hit_count).toBe(1);

    // Staying inside for the rest of the spin does not hit again
    advance_time(state, new Set(), CHARGE_ACTIVE_DURATION);
    expect(state.dummy.hit_count).toBe(1);
  });

  it("does not deal damage during windup, recovery, or cooldown", () => {
    const state = create_game_state();
    state.player.x = state.dummy.x - 30;
    state.player.y = state.dummy.y;
    start_attack_hold(state);
    advance_time(state, new Set(), CHARGE_HOLD_THRESHOLD + 0.2);
    expect(state.charge.phase).toBe("charging");
    expect(state.dummy.hit_count).toBe(0);

    // Move dummy out during active so it isn't hit during the spin
    state.dummy.x = state.player.x + 200;
    release_attack_hold(state);
    advance_time(state, new Set(), CHARGE_ACTIVE_DURATION + 0.01);
    expect(state.charge.phase).toBe("recovery");

    // Move dummy back inside during recovery and cooldown
    state.dummy.x = state.player.x + 20;
    advance_time(state, new Set(), CHARGE_RECOVERY_DURATION + 0.01);
    expect(state.charge.phase).toBe("cooldown");
    expect(state.dummy.hit_count).toBe(0);

    advance_time(state, new Set(), CHARGE_COOLDOWN + 0.01);
    expect(state.charge.phase).toBe("idle");
    expect(state.dummy.hit_count).toBe(0);
  });

  it("transitions idle -> holding -> charging -> active -> recovery -> cooldown -> idle and blocks re-attack until idle", () => {
    const state = create_game_state();
    start_attack_hold(state);
    advance_time(state, new Set(), CHARGE_HOLD_THRESHOLD + 0.1);
    release_attack_hold(state);

    expect(state.charge.phase).toBe("active");
    expect(start_attack_hold(state)).toBe(false);
    expect(start_swing(state)).toBe(false);

    advance_time(state, new Set(), CHARGE_ACTIVE_DURATION + 0.01);
    expect(state.charge.phase).toBe("recovery");
    expect(start_attack_hold(state)).toBe(false);
    expect(start_swing(state)).toBe(false);

    advance_time(state, new Set(), CHARGE_RECOVERY_DURATION + 0.01);
    expect(state.charge.phase).toBe("cooldown");
    expect(start_attack_hold(state)).toBe(false);

    advance_time(state, new Set(), CHARGE_COOLDOWN + 0.01);
    expect(state.charge.phase).toBe("idle");
    expect(start_attack_hold(state)).toBe(true);
  });

  it("slows movement to 25% during active spin and recovery and restores full speed on cooldown", () => {
    const normal = create_game_state();
    const spinning = create_game_state();

    update_game_state(normal, new Set(["KeyD"]), 0.04);
    const normal_dx = normal.player.x - ROOM_WORLD_WIDTH / 2;

    start_attack_hold(spinning);
    advance_time(spinning, new Set(), CHARGE_HOLD_THRESHOLD + 0.1);
    release_attack_hold(spinning);
    expect(spinning.charge.phase).toBe("active");

    const active_start_x = spinning.player.x;
    update_game_state(spinning, new Set(["KeyD"]), 0.04);
    expect(spinning.player.x - active_start_x).toBeCloseTo(normal_dx * CHARGE_ACTIVE_MOVE_SPEED_SCALE, 5);

    advance_time(spinning, new Set(), CHARGE_ACTIVE_DURATION);
    expect(spinning.charge.phase).toBe("recovery");

    const recovery_start_x = spinning.player.x;
    update_game_state(spinning, new Set(["KeyD"]), 0.04);
    expect(spinning.player.x - recovery_start_x).toBeCloseTo(normal_dx * CHARGE_RECOVERY_MOVE_SPEED_SCALE, 5);

    advance_time(spinning, new Set(), CHARGE_RECOVERY_DURATION);
    expect(spinning.charge.phase).toBe("cooldown");

    const after_start_x = spinning.player.x;
    update_game_state(spinning, new Set(["KeyD"]), 0.04);
    expect(spinning.player.x - after_start_x).toBeCloseTo(normal_dx, 5);
  });

  it("locks radius at release value and ignores targets only in the 1.15x visual expansion", () => {
    const state = create_game_state();
    state.player.x = state.dummy.x - 130;
    state.player.y = state.dummy.y;
    start_attack_hold(state);
    advance_time(state, new Set(), CHARGE_HOLD_THRESHOLD + CHARGE_GROW_DURATION + 0.1);
    expect(state.charge.radius).toBe(CHARGE_MAX_RADIUS);

    release_attack_hold(state);
    expect(state.charge.release_radius).toBe(CHARGE_MAX_RADIUS);
    advance_time(state, new Set(), 0.2);
    expect(state.dummy.hit_count).toBe(0);
  });
});
