import { describe, expect, it } from "vite-plus/test";
import { get_ability_duration } from "./combat.ts";
import { MANNEQUIN } from "./entities/index.ts";
import { WEAPONS } from "./entities/weapons/index.ts";
import { start_swing, update_game_state } from "./game.ts";
import { compute_movement_vector, create_game_state, update_aim, type GameState } from "./game_state.ts";
import { ROOM_WORLD_HEIGHT, ROOM_WORLD_WIDTH } from "./world/world.ts";

const SWING_DURATION = get_ability_duration(WEAPONS.greatsword.basic_attack);

function advance_time(state: GameState, pressed_keys: Set<string>, seconds: number) {
  let remaining = seconds;
  while (remaining > 0) {
    const step = Math.min(remaining, 0.01);
    update_game_state(state, pressed_keys, step);
    remaining -= step;
  }
}

describe("compute_movement_vector", () => {
  it("returns zero when no keys are pressed", () => {
    expect(compute_movement_vector(new Set())).toEqual({ x: 0, y: 0 });
  });

  it("cancels opposite keys", () => {
    expect(compute_movement_vector(new Set(["KeyA", "KeyD"]))).toEqual({ x: 0, y: 0 });
    expect(compute_movement_vector(new Set(["KeyW", "KeyS"]))).toEqual({ x: 0, y: 0 });
  });

  it("normalizes diagonal movement", () => {
    const vector = compute_movement_vector(new Set(["KeyW", "KeyD"]));
    expect(Math.hypot(vector.x, vector.y)).toBeCloseTo(1, 6);
  });
});

describe("update_game_state", () => {
  it("stops immediately when keys are released", () => {
    const state = create_game_state();
    update_game_state(state, new Set(["KeyD"]), 0.016);
    const moved_x = state.player.x;

    update_game_state(state, new Set(), 0.016);
    expect(state.player.is_moving).toBe(false);
    expect(state.player.x).toBe(moved_x);
  });

  it("keeps movement direction independent of aim direction and facing", () => {
    const state = create_game_state();
    const start_x = state.player.x;
    update_aim(state, state.player.x + 100, state.player.y);
    expect(state.player.facing).toBe(1);

    update_game_state(state, new Set(["KeyA"]), 0.016);
    expect(state.player.facing).toBe(1);
    expect(state.player.x).toBeLessThan(start_x);

    update_aim(state, state.player.x - 100, state.player.y);
    expect(state.player.facing).toBe(-1);

    const after_left = state.player.x;
    update_game_state(state, new Set(["KeyD"]), 0.016);
    expect(state.player.facing).toBe(-1);
    expect(state.player.x).toBeGreaterThan(after_left);
  });

  it("clamps player position inside the room bounds", () => {
    const state = create_game_state();
    for (let i = 0; i < 200; i += 1) {
      update_game_state(state, new Set(["KeyA", "KeyW"]), 0.05);
    }
    expect(state.player.x).toBe(MANNEQUIN.radius.x);
    expect(state.player.y).toBe(MANNEQUIN.radius.y);

    for (let i = 0; i < 200; i += 1) {
      update_game_state(state, new Set(["KeyD", "KeyS"]), 0.05);
    }
    expect(state.player.x).toBe(ROOM_WORLD_WIDTH - MANNEQUIN.radius.x);
    expect(state.player.y).toBe(ROOM_WORLD_HEIGHT - MANNEQUIN.radius.y);
  });
});

describe("twin-stick aim and facing", () => {
  it("toggles is_facing_up with hysteresis when aiming up and back down", () => {
    const state = create_game_state();
    expect(state.player.is_facing_up).toBe(false);

    update_aim(state, state.player.x, state.player.y - 100);
    expect(state.player.is_facing_up).toBe(true);

    // Stay in hysteresis band (-30 deg = -0.167*PI)
    const band_angle = -Math.PI * 0.17;
    update_aim(state, state.player.x + Math.cos(band_angle) * 100, state.player.y + Math.sin(band_angle) * 100);
    expect(state.player.is_facing_up).toBe(true);

    // Exit band (0 deg = straight right)
    update_aim(state, state.player.x + 100, state.player.y);
    expect(state.player.is_facing_up).toBe(false);
  });

  it("advances idle_time when standing still and resets it when moving or swinging", () => {
    const state = create_game_state();
    update_game_state(state, new Set(), 0.05);
    expect(state.player.idle_time).toBeGreaterThan(0);

    update_game_state(state, new Set(["KeyD"]), 0.05);
    expect(state.player.idle_time).toBe(0);

    update_game_state(state, new Set(), 0.05);
    expect(state.player.idle_time).toBeGreaterThan(0);

    start_swing(state);
    update_game_state(state, new Set(), 0.05);
    expect(state.player.idle_time).toBe(0);
  });

  it("computes world-space aim angle, flips facing from mouse side, and locks facing during swing", () => {
    const state = create_game_state();

    update_aim(state, state.player.x, state.player.y - 100);
    expect(state.player.aim_angle).toBeCloseTo(-Math.PI / 2, 6);

    update_aim(state, state.player.x - 50, state.player.y + 50);
    expect(state.player.aim_angle).toBeCloseTo((3 * Math.PI) / 4, 6);
    expect(state.player.facing).toBe(-1);

    start_swing(state);
    update_aim(state, state.player.x + 80, state.player.y);
    expect(state.player.facing).toBe(-1);

    advance_time(state, new Set(), SWING_DURATION + 0.01);
    expect(state.swing.phase).toBe("cooldown");
    update_aim(state, state.player.x + 80, state.player.y);
    expect(state.player.facing).toBe(1);
  });
});
