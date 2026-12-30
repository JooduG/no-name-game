import { describe, expect, it } from "vite-plus/test";
import { FLOOR_TILE, HERO_PALETTE, HERO_SPRITE, ROOM_PALETTE, WALL_TILE, format_sprite_code } from "./sprites.js";
import {
  PLAYER_RADIUS_X,
  PLAYER_RADIUS_Y,
  ROOM_WORLD_HEIGHT,
  ROOM_WORLD_WIDTH,
  compute_movement_vector,
  create_game_state,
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
  it("defines valid character grids for hero, floor, and wall", () => {
    assert_valid_grid(HERO_SPRITE, 16, 16, HERO_PALETTE);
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
