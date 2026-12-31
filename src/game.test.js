import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { SWING_ACTIVE_END, SWING_ACTIVE_START, SWING_DURATION, get_ability } from "./abilities.js";
import { CHARACTERS, DUMMY, HERO } from "./characters/index.js";
import { compute_movement_vector, create_game_state, start_swing, update_aim, update_game_state } from "./game.js";
import {
  CAMERA_ZOOM,
  FLOOR_TILE,
  PROJECTION_Y,
  ROOM_SCREEN_HEIGHT,
  ROOM_WORLD_HEIGHT,
  ROOM_WORLD_WIDTH,
  WALL_HEIGHT,
  WALL_TILE,
  client_to_world,
  compute_camera,
} from "./world.js";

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
    expect(state.player.x).toBe(HERO.radius.x);
    expect(state.player.y).toBe(HERO.radius.y);

    for (let i = 0; i < 200; i += 1) {
      update_game_state(state, new Set(["KeyD", "KeyS"]), 0.05);
    }
    expect(state.player.x).toBe(ROOM_WORLD_WIDTH - HERO.radius.x);
    expect(state.player.y).toBe(ROOM_WORLD_HEIGHT - HERO.radius.y);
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

function assert_valid_png(url, expected_width, expected_height) {
  expect(typeof url).toBe("string");
  let bytes;
  if (url.startsWith("data:image/png;base64,")) {
    bytes = Buffer.from(url.slice("data:image/png;base64,".length), "base64");
  } else {
    const relative = url.replace(/^\/+/, "");
    const full_path = path.resolve(process.cwd(), relative);
    expect(fs.existsSync(full_path)).toBe(true);
    bytes = fs.readFileSync(full_path);
  }
  expect(bytes[0]).toBe(0x89);
  expect(bytes[1]).toBe(0x50);
  expect(bytes[2]).toBe(0x4e);
  expect(bytes[3]).toBe(0x47);
  expect(bytes.readUInt32BE(16)).toBe(expected_width);
  expect(bytes.readUInt32BE(20)).toBe(expected_height);
}

describe("sprites and definitions", () => {
  it("defines valid character sprites for hero, slash, dummy, floor, and wall", () => {
    assert_valid_png(HERO.sprites.idle, 64, 64);
    assert_valid_png(HERO.sprites.idle_back, 64, 64);
    assert_valid_png(HERO.sprites.swing_0, 64, 64);
    assert_valid_png(HERO.sprites.swing_1, 64, 64);
    assert_valid_png(HERO.sprites.swing_2, 64, 64);
    assert_valid_png(HERO.sprites.swing_3, 64, 64);
    assert_valid_png(DUMMY.sprites.idle, 64, 64);
    assert_valid_png(FLOOR_TILE, 64, 64);
    assert_valid_png(WALL_TILE, 64, 64);
  });

  it("defines valid progressive elliptical slash_arc geometry for hero", () => {
    const arc = HERO.slash_arc;
    expect(arc).toBeTypeOf("object");
    expect(Number.isFinite(arc.center.x)).toBe(true);
    expect(Number.isFinite(arc.center.y)).toBe(true);
    expect(arc.center.x).toBeGreaterThanOrEqual(0);
    expect(arc.center.x).toBeLessThanOrEqual(63);
    expect(arc.center.y).toBeGreaterThanOrEqual(0);
    expect(arc.center.y).toBeLessThanOrEqual(63);
    expect(Number.isFinite(arc.radii.x)).toBe(true);
    expect(Number.isFinite(arc.radii.y)).toBe(true);
    expect(arc.radii.x).toBeGreaterThan(0);
    expect(arc.radii.y).toBeGreaterThan(0);
    expect(Number.isFinite(arc.band_width)).toBe(true);
    expect(arc.band_width).toBeGreaterThan(0);
    expect(Number.isFinite(arc.start_deg)).toBe(true);
    expect(Number.isFinite(arc.end_deg)).toBe(true);
    expect(arc.end_deg).toBeGreaterThan(arc.start_deg);
  });

  it("registers character definitions with required fields, scale, anchor, and valid sprites", () => {
    expect(CHARACTERS.length).toBeGreaterThanOrEqual(2);
    expect(HERO.scale).toBe(1);
    expect(DUMMY.scale).toBe(1);
    for (const character of CHARACTERS) {
      expect(typeof character.id).toBe("string");
      expect(typeof character.name).toBe("string");
      expect(character.hp).toBeGreaterThan(0);
      expect(character.scale).toBeGreaterThan(0);
      expect(character.anchor.x).toBeGreaterThanOrEqual(0);
      expect(character.anchor.x).toBeLessThanOrEqual(1);
      expect(character.anchor.y).toBeGreaterThanOrEqual(0);
      expect(character.anchor.y).toBeLessThanOrEqual(1);
      expect(character.sprites).toBeTypeOf("object");
      for (const entry of Object.values(character.sprites)) {
        if (typeof entry === "string") {
          expect(entry.length).toBeGreaterThan(0);
        } else {
          const height = entry.length;
          const width = entry[0].length;
          assert_valid_grid(entry, width, height, character.palette);
        }
      }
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

describe("twin-stick aim and coordinate conversion", () => {
  it("converts screen coordinates to world coordinates with camera zoom and projection inversion", () => {
    const camera = { x: 200, y: 100, zoom: CAMERA_ZOOM, viewport_width: 800, viewport_height: 600 };
    const unscaled_rect = { left: 0, top: 0, width: 800, height: 600 };
    const center = client_to_world(400, 300, unscaled_rect, camera);
    expect(center.x).toBeCloseTo(200, 6);
    expect(center.y).toBeCloseTo(100 / PROJECTION_Y, 6);

    const offset = client_to_world(400 + 80 * CAMERA_ZOOM, 300 + 50 * PROJECTION_Y * CAMERA_ZOOM, unscaled_rect, camera);
    expect(offset.x).toBeCloseTo(280, 6);
    expect(offset.y).toBeCloseTo(100 / PROJECTION_Y + 50, 6);

    const scaled_rect = { left: 10, top: 20, width: 400, height: 300 };
    const scaled = client_to_world(10 + 200, 20 + 150, scaled_rect, camera);
    expect(scaled.x).toBeCloseTo(200, 6);
    expect(scaled.y).toBeCloseTo(100 / PROJECTION_Y, 6);
  });

  it("centers camera when viewport exceeds room and clamps to room edges when smaller", () => {
    const state = create_game_state();
    const wide = compute_camera(state.player, 1920, 1080, CAMERA_ZOOM);
    expect(wide.x).toBeCloseTo(ROOM_WORLD_WIDTH / 2, 6);
    expect(wide.y).toBeCloseTo((-WALL_HEIGHT + ROOM_SCREEN_HEIGHT) / 2, 6);

    state.player.x = 0;
    state.player.y = 0;
    const clamped = compute_camera(state.player, 640, 480, CAMERA_ZOOM);
    expect(clamped.x).toBeCloseTo(160, 6);
    expect(clamped.y).toBeCloseTo(-WALL_HEIGHT + 120, 6);
  });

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

describe("sword swing and target dummy", () => {
  const swing_cooldown = get_ability(HERO, "swing").cooldown;

  it("transitions idle -> swinging -> cooldown -> idle and blocks restart until idle", () => {
    const state = create_game_state();
    expect(state.swing.phase).toBe("idle");

    expect(start_swing(state)).toBe(true);
    expect(state.swing.phase).toBe("swinging");
    expect(start_swing(state)).toBe(false);

    advance_time(state, new Set(), SWING_DURATION + 0.01);
    expect(state.swing.phase).toBe("cooldown");
    expect(start_swing(state)).toBe(false);

    advance_time(state, new Set(), swing_cooldown + 0.01);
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

  it("uses heavier greatsword swing and cooldown timings", () => {
    expect(SWING_ACTIVE_START).toBe(0.16);
    expect(SWING_ACTIVE_END).toBe(0.3);
    expect(SWING_DURATION).toBe(0.45);
    expect(get_ability(HERO, "swing").cooldown).toBe(0.18);
  });

  it("hits dummy once per swing when inside the active hitbox", () => {
    const state = create_game_state();
    state.player.facing = 1;
    state.player.x = state.dummy.x - 40;
    state.player.y = state.dummy.y;

    start_swing(state);
    advance_time(state, new Set(), SWING_ACTIVE_START - 0.02);
    expect(state.dummy.hit_count).toBe(0);

    update_game_state(state, new Set(), 0.03);
    update_game_state(state, new Set(), 0.03);
    expect(state.dummy.hit_count).toBe(1);
    expect(state.dummy.hp).toBe(DUMMY.hp - 1);
  });

  it("does not hit dummy when idle, out of range, or behind the hero", () => {
    const state = create_game_state();
    state.player.facing = 1;
    state.player.x = state.dummy.x - 40;
    state.player.y = state.dummy.y;

    update_game_state(state, new Set(), 0.05);
    expect(state.dummy.hit_count).toBe(0);

    state.player.x = state.dummy.x - 120;
    start_swing(state);
    advance_time(state, new Set(), SWING_DURATION + swing_cooldown + 0.02);
    expect(state.dummy.hit_count).toBe(0);

    state.player.x = state.dummy.x - 40;
    update_aim(state, state.player.x - 100, state.player.y);
    start_swing(state);
    advance_time(state, new Set(), SWING_DURATION + swing_cooldown + 0.02);
    expect(state.dummy.hit_count).toBe(0);
  });

  it("hits dummy when aiming up, down, or diagonally within the swing arc", () => {
    const offsets = [
      { dx: 0, dy: 40 }, // dummy directly above hero (aim up)
      { dx: 0, dy: -40 }, // dummy directly below hero (aim down)
      { dx: -30, dy: 30 }, // dummy diagonally up-right from hero
    ];

    for (const offset of offsets) {
      const state = create_game_state();
      state.player.x = state.dummy.x + offset.dx;
      state.player.y = state.dummy.y + offset.dy;
      update_aim(state, state.dummy.x, state.dummy.y);

      start_swing(state);
      advance_time(state, new Set(), SWING_DURATION + swing_cooldown + 0.02);
      expect(state.dummy.hit_count).toBe(1);
    }
  });

  it("misses when dummy is outside the 60-degree half-arc", () => {
    const state = create_game_state();
    state.player.x = state.dummy.x - 40;
    state.player.y = state.dummy.y;
    // Aim straight up (90 degrees away from dummy to the right)
    update_aim(state, state.player.x, state.player.y - 40);

    start_swing(state);
    advance_time(state, new Set(), SWING_DURATION + swing_cooldown + 0.02);
    expect(state.dummy.hit_count).toBe(0);
  });

  it("locks swing aim angle at start so moving mouse mid-swing does not steer it", () => {
    const state = create_game_state();
    state.player.x = state.dummy.x - 40;
    state.player.y = state.dummy.y;
    update_aim(state, state.dummy.x, state.dummy.y);

    start_swing(state);
    update_aim(state, state.player.x - 100, state.player.y);
    advance_time(state, new Set(), SWING_DURATION + swing_cooldown + 0.02);
    expect(state.dummy.hit_count).toBe(1);
  });

  it("breaks dummy at 0 HP and respawns after delay", () => {
    const state = create_game_state();
    state.player.facing = 1;
    state.player.x = state.dummy.x - 40;
    state.player.y = state.dummy.y;

    for (let i = 0; i < DUMMY.hp; i += 1) {
      start_swing(state);
      advance_time(state, new Set(), SWING_DURATION + swing_cooldown + 0.02);
    }

    expect(state.dummy.hp).toBe(0);
    expect(state.dummy.hit_count).toBe(DUMMY.hp);

    advance_time(state, new Set(), DUMMY.respawn_delay + 0.05);
    expect(state.dummy.hp).toBe(DUMMY.hp);
    expect(state.dummy.hit_count).toBe(DUMMY.hp);
  });
});
