import { describe, expect, it } from "vite-plus/test";
import {
  DUMMY_BROKEN_SPRITE,
  DUMMY_PALETTE,
  DUMMY_SPRITE,
  FLOOR_TILE,
  HERO_PALETTE,
  HERO_SPRITE,
  HERO_SWING_0,
  HERO_SWING_1,
  HERO_SWING_2,
  ROOM_PALETTE,
  SLASH_SPRITE,
  WALL_TILE,
  format_sprite_code,
} from "./sprites.js";
import {
  DUMMY_MAX_HP,
  DUMMY_RESPAWN_DELAY,
  PLAYER_RADIUS_X,
  PLAYER_RADIUS_Y,
  ROOM_WORLD_HEIGHT,
  ROOM_WORLD_WIDTH,
  SWING_ACTIVE_START,
  SWING_COOLDOWN,
  SWING_DURATION,
  compute_movement_vector,
  create_game_state,
  start_swing,
  update_game_state,
} from "./game.js";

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

  it("flips horizontal facing on A/D and preserves it on W/S", () => {
    const state = create_game_state();
    update_game_state(state, new Set(["KeyA"]), 0.016);
    expect(state.player.facing).toBe(-1);

    update_game_state(state, new Set(["KeyW"]), 0.016);
    expect(state.player.facing).toBe(-1);

    update_game_state(state, new Set(["KeyD"]), 0.016);
    expect(state.player.facing).toBe(1);
  });

  it("clamps player position inside the room bounds", () => {
    const state = create_game_state();
    for (let i = 0; i < 200; i += 1) {
      update_game_state(state, new Set(["KeyA", "KeyW"]), 0.05);
    }
    expect(state.player.x).toBe(PLAYER_RADIUS_X);
    expect(state.player.y).toBe(PLAYER_RADIUS_Y);

    for (let i = 0; i < 200; i += 1) {
      update_game_state(state, new Set(["KeyD", "KeyS"]), 0.05);
    }
    expect(state.player.x).toBe(ROOM_WORLD_WIDTH - PLAYER_RADIUS_X);
    expect(state.player.y).toBe(ROOM_WORLD_HEIGHT - PLAYER_RADIUS_Y);
  });
});

function assert_valid_grid(grid, width, height, palette) {
  expect(grid).toHaveLength(height);
  for (const row of grid) {
    expect(row).toHaveLength(width);
    for (const char of row) {
      expect(char === "." || Object.hasOwn(palette, char)).toBe(true);
    }
  }
}

describe("sprites", () => {
  it("defines valid character grids for hero, swing, slash, dummy, floor, and wall", () => {
    assert_valid_grid(HERO_SPRITE, 16, 16, HERO_PALETTE);
    assert_valid_grid(HERO_SWING_0, 16, 16, HERO_PALETTE);
    assert_valid_grid(HERO_SWING_1, 16, 16, HERO_PALETTE);
    assert_valid_grid(HERO_SWING_2, 16, 16, HERO_PALETTE);
    assert_valid_grid(SLASH_SPRITE, 12, 14, HERO_PALETTE);
    assert_valid_grid(DUMMY_SPRITE, 16, 16, DUMMY_PALETTE);
    assert_valid_grid(DUMMY_BROKEN_SPRITE, 16, 16, DUMMY_PALETTE);
    assert_valid_grid(FLOOR_TILE, 16, 11, ROOM_PALETTE);
    assert_valid_grid(WALL_TILE, 16, 16, ROOM_PALETTE);
  });

  it("formats paste-ready HERO_SPRITE code", () => {
    const code = format_sprite_code(HERO_SPRITE);
    expect(code.startsWith("export const HERO_SPRITE = [\n")).toBe(true);
    expect(code.endsWith("\n];")).toBe(true);
    for (const row of HERO_SPRITE) {
      expect(code).toContain(`  "${row}",`);
    }
  });
});

function advance_time(state, pressed_keys, seconds) {
  let remaining = seconds;
  while (remaining > 0) {
    const step = Math.min(remaining, 0.01);
    update_game_state(state, pressed_keys, step);
    remaining -= step;
  }
}

describe("sword swing and target dummy", () => {
  it("transitions idle -> swinging -> cooldown -> idle and blocks restart until idle", () => {
    const state = create_game_state();
    expect(state.swing.phase).toBe("idle");

    expect(start_swing(state)).toBe(true);
    expect(state.swing.phase).toBe("swinging");
    expect(start_swing(state)).toBe(false);

    advance_time(state, new Set(), SWING_DURATION + 0.01);
    expect(state.swing.phase).toBe("cooldown");
    expect(start_swing(state)).toBe(false);

    advance_time(state, new Set(), SWING_COOLDOWN + 0.01);
    expect(state.swing.phase).toBe("idle");
    expect(start_swing(state)).toBe(true);
  });

  it("pauses movement during swing and resumes during cooldown", () => {
    const state = create_game_state();
    const start_x = state.player.x;
    start_swing(state);

    update_game_state(state, new Set(["KeyD"]), 0.05);
    expect(state.player.x).toBe(start_x);
    expect(state.player.is_moving).toBe(false);

    advance_time(state, new Set(), SWING_DURATION);
    expect(state.swing.phase).toBe("cooldown");

    update_game_state(state, new Set(["KeyD"]), 0.05);
    expect(state.player.x).toBeGreaterThan(start_x);
  });

  it("hits dummy once per swing when inside the active hitbox", () => {
    const state = create_game_state();
    state.player.facing = 1;
    state.player.x = state.dummy.x - 40;
    state.player.y = state.dummy.y;

    start_swing(state);
    // Still in wind-up: no hit yet
    update_game_state(state, new Set(), SWING_ACTIVE_START - 0.02);
    expect(state.dummy.hit_count).toBe(0);

    // Multiple active frames: registers only once
    update_game_state(state, new Set(), 0.03);
    update_game_state(state, new Set(), 0.03);
    expect(state.dummy.hit_count).toBe(1);
    expect(state.dummy.hp).toBe(DUMMY_MAX_HP - 1);
  });

  it("does not hit dummy when idle, out of range, or behind the hero", () => {
    const state = create_game_state();
    state.player.facing = 1;
    state.player.x = state.dummy.x - 40;
    state.player.y = state.dummy.y;

    // Idle
    update_game_state(state, new Set(), 0.05);
    expect(state.dummy.hit_count).toBe(0);

    // Out of range
    state.player.x = state.dummy.x - 120;
    start_swing(state);
    advance_time(state, new Set(), SWING_DURATION + SWING_COOLDOWN + 0.02);
    expect(state.dummy.hit_count).toBe(0);

    // Behind hero (facing left while dummy is to the right)
    state.player.x = state.dummy.x - 40;
    state.player.facing = -1;
    start_swing(state);
    advance_time(state, new Set(), SWING_DURATION + SWING_COOLDOWN + 0.02);
    expect(state.dummy.hit_count).toBe(0);
  });

  it("breaks dummy at 0 HP and respawns after delay", () => {
    const state = create_game_state();
    state.player.facing = 1;
    state.player.x = state.dummy.x - 40;
    state.player.y = state.dummy.y;

    for (let i = 0; i < DUMMY_MAX_HP; i += 1) {
      start_swing(state);
      advance_time(state, new Set(), SWING_DURATION + SWING_COOLDOWN + 0.02);
    }

    expect(state.dummy.hp).toBe(0);
    expect(state.dummy.hit_count).toBe(DUMMY_MAX_HP);

    advance_time(state, new Set(), DUMMY_RESPAWN_DELAY + 0.05);
    expect(state.dummy.hp).toBe(DUMMY_MAX_HP);
    expect(state.dummy.hit_count).toBe(DUMMY_MAX_HP);
  });
});
