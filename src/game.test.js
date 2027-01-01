import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { get_spin_frame } from "./characters/cowen/cowen.js";
import { CHARACTERS, COWEN, DUMMY, JULIEN, MANNEQUIN, PLAYABLE_CHARACTERS, SLIME } from "./characters/index.js";
import { get_volley_angles, get_volley_shot_count } from "./characters/julien/julien.js";
import { compute_rig_pose } from "./characters/mannequin/mannequin.js";
import { get_slime_max_hp, get_slime_speed_scale } from "./characters/slime/slime.js";
import { apply_hit, get_ability, get_ability_duration, get_active_window } from "./combat.js";

const COWEN_BASIC_ATTACK = get_ability(COWEN, "basic_attack");
const COWEN_CHARGE_ATTACK = get_ability(COWEN, "charge_attack");
const SWING_DURATION = get_ability_duration(COWEN_BASIC_ATTACK);
const { start: SWING_ACTIVE_START, end: SWING_ACTIVE_END } = get_active_window(COWEN_BASIC_ATTACK);
const SWING_ARC_DEGREES = COWEN_BASIC_ATTACK.arc_degrees;
const CHARGE_HOLD_THRESHOLD = COWEN_CHARGE_ATTACK.hold_threshold;
const CHARGE_MIN_RADIUS = COWEN_CHARGE_ATTACK.min_radius;
const CHARGE_MAX_RADIUS = COWEN_CHARGE_ATTACK.max_radius;
const CHARGE_GROW_DURATION = COWEN_CHARGE_ATTACK.windup.duration;
const CHARGE_MOVE_SPEED_SCALE = COWEN_CHARGE_ATTACK.windup.move_speed_scale;
const CHARGE_COOLDOWN = COWEN_CHARGE_ATTACK.cooldown;
const CHARGE_ACTIVE_DURATION = COWEN_CHARGE_ATTACK.active.duration;
const CHARGE_RECOVERY_DURATION = COWEN_CHARGE_ATTACK.recovery.duration;
const CHARGE_RELEASE_FRAME_INTERVAL = CHARGE_ACTIVE_DURATION / COWEN.sprites.spin.length;
const CHARGE_ACTIVE_MOVE_SPEED_SCALE = COWEN_CHARGE_ATTACK.active.move_speed_scale;
const CHARGE_RECOVERY_MOVE_SPEED_SCALE = COWEN_CHARGE_ATTACK.recovery.move_speed_scale;
import {
  compute_movement_vector,
  create_game_state,
  cycle_rig_tunic,
  drain_events,
  release_attack_hold,
  set_rig_weapon,
  start_attack_hold,
  start_swing,
  switch_character,
  toggle_hero_rig,
  toggle_slime,
  update_aim,
  update_game_state,
} from "./game.js";
import { get_player_sprite } from "./render.js";
import { is_muted, set_muted, toggle_mute } from "./sound.js";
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
} from "./world/world.js";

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
    expect(state.player.x).toBe(COWEN.radius.x);
    expect(state.player.y).toBe(COWEN.radius.y);

    for (let i = 0; i < 200; i += 1) {
      update_game_state(state, new Set(["KeyD", "KeyS"]), 0.05);
    }
    expect(state.player.x).toBe(ROOM_WORLD_WIDTH - COWEN.radius.x);
    expect(state.player.y).toBe(ROOM_WORLD_HEIGHT - COWEN.radius.y);
  });
});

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
  it("defines valid character sprites for hero, dummy, floor, and wall", () => {
    assert_valid_png(COWEN.sprites.idle, 64, 64);
    assert_valid_png(COWEN.sprites.idle_back, 64, 64);
    expect(COWEN.sprites.walk).toHaveLength(2);
    for (const url of COWEN.sprites.walk) {
      assert_valid_png(url, 64, 64);
    }
    expect(COWEN.sprites.walk_back).toHaveLength(2);
    for (const url of COWEN.sprites.walk_back) {
      assert_valid_png(url, 64, 64);
    }
    assert_valid_png(COWEN.sprites.hurt, 64, 64);
    expect(COWEN.sprites.swing).toHaveLength(4);
    for (const url of COWEN.sprites.swing) {
      assert_valid_png(url, 64, 64);
    }
    expect(COWEN.sprites.spin).toHaveLength(4);
    for (const url of COWEN.sprites.spin) {
      assert_valid_png(url, 64, 64);
    }
    assert_valid_png(DUMMY.sprites.idle, 64, 64);
    assert_valid_png(JULIEN.sprites.idle, 64, 64);
    assert_valid_png(JULIEN.sprites.idle_back, 64, 64);
    expect(JULIEN.sprites.walk).toHaveLength(2);
    for (const url of JULIEN.sprites.walk) {
      assert_valid_png(url, 64, 64);
    }
    expect(JULIEN.sprites.walk_back).toHaveLength(2);
    for (const url of JULIEN.sprites.walk_back) {
      assert_valid_png(url, 64, 64);
    }
    assert_valid_png(JULIEN.sprites.hurt, 64, 64);
    assert_valid_png(JULIEN.sprites.draw, 64, 64);
    assert_valid_png(JULIEN.sprites.draw_back, 64, 64);
    assert_valid_png(JULIEN.sprites.release, 64, 64);
    assert_valid_png(FLOOR_TILE, 64, 64);
    assert_valid_png(WALL_TILE, 64, 64);
  });

  it("registers character definitions with required fields, scale, anchor, and valid sprites", () => {
    expect(CHARACTERS.length).toBeGreaterThanOrEqual(2);
    expect(COWEN.scale).toBe(1);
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
        if (Array.isArray(entry)) {
          for (const item of entry) {
            expect(typeof item).toBe("string");
            expect(item.length).toBeGreaterThan(0);
          }
        } else {
          expect(typeof entry).toBe("string");
          expect(entry.length).toBeGreaterThan(0);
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
  const swing_cooldown = get_ability(COWEN, "basic_attack").cooldown;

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

  it("allows movement during swing and cooldown", () => {
    const state = create_game_state();
    const start_x = state.player.x;
    start_swing(state);

    update_game_state(state, new Set(["KeyD"]), 0.05);
    expect(state.player.x).toBeGreaterThan(start_x);
    expect(state.player.is_moving).toBe(true);

    const mid_x = state.player.x;
    advance_time(state, new Set(), SWING_DURATION);
    expect(state.swing.phase).toBe("cooldown");

    update_game_state(state, new Set(["KeyD"]), 0.05);
    expect(state.player.x).toBeGreaterThan(mid_x);
  });

  it("scales movement speed during basic_attack active window only", () => {
    const normal = create_game_state();
    const swinging = create_game_state();
    const scale = get_ability(COWEN, "basic_attack").active.move_speed_scale;

    update_game_state(normal, new Set(["KeyD"]), 0.04);
    const normal_dx = normal.player.x - ROOM_WORLD_WIDTH / 2;

    start_swing(swinging);
    // Windup: full speed
    const windup_start_x = swinging.player.x;
    update_game_state(swinging, new Set(["KeyD"]), 0.04);
    expect(swinging.player.x - windup_start_x).toBeCloseTo(normal_dx, 5);

    // Active window: scaled speed
    advance_time(swinging, new Set(), SWING_ACTIVE_START - 0.04);
    const active_start_x = swinging.player.x;
    update_game_state(swinging, new Set(["KeyD"]), 0.04);
    expect(swinging.player.x - active_start_x).toBeCloseTo(normal_dx * scale, 5);

    // Recovery: full speed again
    advance_time(swinging, new Set(), SWING_ACTIVE_END - SWING_ACTIVE_START);
    const recovery_start_x = swinging.player.x;
    update_game_state(swinging, new Set(["KeyD"]), 0.04);
    expect(swinging.player.x - recovery_start_x).toBeCloseTo(normal_dx, 5);

    // Cooldown: full speed
    advance_time(swinging, new Set(), SWING_DURATION - SWING_ACTIVE_END);
    expect(swinging.swing.phase).toBe("cooldown");
    const cooldown_start_x = swinging.player.x;
    update_game_state(swinging, new Set(["KeyD"]), 0.04);
    expect(swinging.player.x - cooldown_start_x).toBeCloseTo(normal_dx, 5);
  });

  it("uses heavier greatsword swing and cooldown timings", () => {
    expect(SWING_ACTIVE_START).toBe(0.15);
    expect(SWING_ACTIVE_END).toBe(0.3);
    expect(SWING_DURATION).toBeCloseTo(0.45, 6);
    expect(SWING_ARC_DEGREES).toBe(70);
    expect(get_ability(COWEN, "basic_attack").cooldown).toBe(0.2);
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

  it("hits at 30 degrees and misses at 40 degrees off aim within reach", () => {
    const distance = 50;

    const hit_state = create_game_state();
    hit_state.player.x = hit_state.dummy.x - distance;
    hit_state.player.y = hit_state.dummy.y;
    const hit_angle = (30 * Math.PI) / 180;
    update_aim(hit_state, hit_state.player.x + Math.cos(hit_angle) * distance, hit_state.player.y + Math.sin(hit_angle) * distance);
    start_swing(hit_state);
    advance_time(hit_state, new Set(), SWING_DURATION + swing_cooldown + 0.02);
    expect(hit_state.dummy.hit_count).toBe(1);

    const miss_state = create_game_state();
    miss_state.player.x = miss_state.dummy.x - distance;
    miss_state.player.y = miss_state.dummy.y;
    const miss_angle = (40 * Math.PI) / 180;
    update_aim(miss_state, miss_state.player.x + Math.cos(miss_angle) * distance, miss_state.player.y + Math.sin(miss_angle) * distance);
    start_swing(miss_state);
    advance_time(miss_state, new Set(), SWING_DURATION + swing_cooldown + 0.02);
    expect(miss_state.dummy.hit_count).toBe(0);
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
    const max_hold = COWEN_CHARGE_ATTACK.windup.max_hold;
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

  it("plays one non-looping 4-frame rotation over 0.5s active at 0.125s per frame and holds last frame in recovery", () => {
    expect(CHARGE_ACTIVE_DURATION).toBe(0.5);
    expect(CHARGE_RECOVERY_DURATION).toBe(0.15);
    expect(CHARGE_RELEASE_FRAME_INTERVAL).toBe(0.125);

    const right = { release_base_facing: 1, release_elapsed: 0 };
    expect(get_spin_frame({ ...right, release_elapsed: 0 })).toBe(0);
    expect(get_spin_frame({ ...right, release_elapsed: CHARGE_RELEASE_FRAME_INTERVAL + 0.001 })).toBe(1);
    expect(get_spin_frame({ ...right, release_elapsed: CHARGE_RELEASE_FRAME_INTERVAL * 2 + 0.001 })).toBe(2);
    expect(get_spin_frame({ ...right, release_elapsed: CHARGE_RELEASE_FRAME_INTERVAL * 3 + 0.001 })).toBe(3);
    expect(get_spin_frame({ ...right, release_elapsed: CHARGE_ACTIVE_DURATION + CHARGE_RECOVERY_DURATION })).toBe(3);

    const left = { release_base_facing: -1, release_elapsed: 0 };
    expect(get_spin_frame({ ...left, release_elapsed: 0 })).toBe(2);
    expect(get_spin_frame({ ...left, release_elapsed: CHARGE_RELEASE_FRAME_INTERVAL + 0.001 })).toBe(3);
    expect(get_spin_frame({ ...left, release_elapsed: CHARGE_RELEASE_FRAME_INTERVAL * 2 + 0.001 })).toBe(0);
    expect(get_spin_frame({ ...left, release_elapsed: CHARGE_RELEASE_FRAME_INTERVAL * 3 + 0.001 })).toBe(1);
    expect(get_spin_frame({ ...left, release_elapsed: CHARGE_ACTIVE_DURATION + CHARGE_RECOVERY_DURATION })).toBe(1);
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

describe("julien bow and multishot", () => {
  const basic = get_ability(JULIEN, "basic_attack");
  const charge = get_ability(JULIEN, "charge_attack");

  it("fires one arrow projectile straight toward aim, hits dummy for 1 damage, and despawns", () => {
    const state = create_game_state(JULIEN, DUMMY);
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
    const range_state = create_game_state(JULIEN, DUMMY);
    range_state.player.x = 100;
    range_state.player.y = 400;
    update_aim(range_state, 500, 400);
    start_swing(range_state);
    advance_time(range_state, new Set(), basic.windup.duration + 0.01);
    expect(range_state.projectiles).toHaveLength(1);
    advance_time(range_state, new Set(), basic.projectile.range / basic.projectile.speed + 0.05);
    expect(range_state.projectiles).toHaveLength(0);

    const bounds_state = create_game_state(JULIEN, DUMMY);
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
    const quick = create_game_state(JULIEN, DUMMY);
    update_aim(quick, quick.player.x + 100, quick.player.y);
    start_attack_hold(quick);
    advance_time(quick, new Set(), charge.hold_threshold - 0.05);
    expect(release_attack_hold(quick)).toBe("swing");
    advance_time(quick, new Set(), basic.windup.duration + 0.01);
    expect(quick.projectiles).toHaveLength(1);

    const mid = create_game_state(JULIEN, DUMMY);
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

    const full = create_game_state(JULIEN, DUMMY);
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
    const state = create_game_state(JULIEN, DUMMY);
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

  it("selects draw_back when aiming up during windup", () => {
    const sprites = {
      idle: "idle",
      idle_back: "idle_back",
      draw: "draw",
      draw_back: "draw_back",
      release: "release",
    };
    const state = create_game_state(JULIEN, DUMMY);

    start_swing(state);
    state.player.is_facing_up = false;
    expect(get_player_sprite(state.player, state.swing, state.charge, basic, sprites)).toBe("draw");
    state.player.is_facing_up = true;
    expect(get_player_sprite(state.player, state.swing, state.charge, basic, sprites)).toBe("draw_back");

    state.swing.elapsed = basic.windup.duration;
    expect(get_player_sprite(state.player, state.swing, state.charge, basic, sprites)).toBe("release");

    state.swing.phase = "idle";
    state.charge.phase = "charging";
    state.charge.shot_count = charge.min_shots;
    state.player.is_facing_up = false;
    expect(get_player_sprite(state.player, state.swing, state.charge, basic, sprites)).toBe("draw");
    state.player.is_facing_up = true;
    expect(get_player_sprite(state.player, state.swing, state.charge, basic, sprites)).toBe("draw_back");

    state.charge.phase = "active";
    expect(get_player_sprite(state.player, state.swing, state.charge, basic, sprites)).toBe("release");
    state.charge.phase = "recovery";
    expect(get_player_sprite(state.player, state.swing, state.charge, basic, sprites)).toBe("release");
  });

  it("switches playable character definition while preserving position and dummy state", () => {
    expect(PLAYABLE_CHARACTERS).toEqual([COWEN, JULIEN, MANNEQUIN]);
    const state = create_game_state(COWEN, DUMMY);
    state.player.x = 180;
    state.player.y = 220;
    state.dummy.hit_count = 3;
    state.dummy.hp = DUMMY.hp - 3;
    start_swing(state);

    switch_character(state, JULIEN);
    expect(state.player.def).toBe(JULIEN);
    expect(state.player.x).toBe(180);
    expect(state.player.y).toBe(220);
    expect(state.dummy.hit_count).toBe(3);
    expect(state.dummy.hp).toBe(DUMMY.hp - 3);
    expect(state.swing.phase).toBe("idle");
    expect(state.charge.phase).toBe("idle");
    expect(state.projectiles).toHaveLength(0);
  });
});

describe("walk cycle and hurt frame", () => {
  const cowen_sprites = {
    idle: "idle",
    idle_back: "idle_back",
    walk: ["walk_0", "walk_1"],
    walk_back: ["walk_back_0", "walk_back_1"],
    hurt: "hurt",
    swing: ["swing_0", "swing_1", "swing_2", "swing_3"],
    spin: ["spin_0", "spin_1", "spin_2", "spin_3"],
  };
  const julien_sprites = {
    idle: "idle",
    idle_back: "idle_back",
    walk: ["walk_0", "walk_1"],
    walk_back: ["walk_back_0", "walk_back_1"],
    hurt: "hurt",
    draw: "draw",
    draw_back: "draw_back",
    release: "release",
  };

  it("cycles walk_0 -> idle -> walk_1 -> idle while moving and stops when idle", () => {
    const state = create_game_state(COWEN, DUMMY);
    const basic = get_ability(COWEN, "basic_attack");
    const step = COWEN.walk_cycle_duration / 4;

    expect(get_player_sprite(state.player, state.swing, state.charge, basic, cowen_sprites)).toBe("idle");

    state.player.is_moving = true;
    state.player.walk_time = 0;
    expect(get_player_sprite(state.player, state.swing, state.charge, basic, cowen_sprites)).toBe("walk_0");
    state.player.walk_time = step + 0.01;
    expect(get_player_sprite(state.player, state.swing, state.charge, basic, cowen_sprites)).toBe("idle");
    state.player.walk_time = step * 2 + 0.01;
    expect(get_player_sprite(state.player, state.swing, state.charge, basic, cowen_sprites)).toBe("walk_1");
    state.player.walk_time = step * 3 + 0.01;
    expect(get_player_sprite(state.player, state.swing, state.charge, basic, cowen_sprites)).toBe("idle");

    update_game_state(state, new Set(), 0.05);
    expect(state.player.is_moving).toBe(false);
    expect(state.player.walk_time).toBe(0);
    expect(get_player_sprite(state.player, state.swing, state.charge, basic, cowen_sprites)).toBe("idle");
  });

  it("selects walk_back cycle when aiming up while moving", () => {
    const state = create_game_state(JULIEN, DUMMY);
    const basic = get_ability(JULIEN, "basic_attack");
    const step = JULIEN.walk_cycle_duration / 4;

    state.player.is_facing_up = true;
    state.player.is_moving = true;
    state.player.walk_time = 0;
    expect(get_player_sprite(state.player, state.swing, state.charge, basic, julien_sprites)).toBe("walk_back_0");
    state.player.walk_time = step + 0.01;
    expect(get_player_sprite(state.player, state.swing, state.charge, basic, julien_sprites)).toBe("idle_back");
    state.player.walk_time = step * 2 + 0.01;
    expect(get_player_sprite(state.player, state.swing, state.charge, basic, julien_sprites)).toBe("walk_back_1");
    state.player.walk_time = step * 3 + 0.01;
    expect(get_player_sprite(state.player, state.swing, state.charge, basic, julien_sprites)).toBe("idle_back");
  });

  it("overrides walk and hurt sprites during attacks", () => {
    const cowen_state = create_game_state(COWEN, DUMMY);
    const cowen_basic = get_ability(COWEN, "basic_attack");
    cowen_state.player.is_moving = true;
    apply_hit(cowen_state.player, 1);
    start_swing(cowen_state);
    expect(get_player_sprite(cowen_state.player, cowen_state.swing, cowen_state.charge, cowen_basic, cowen_sprites)).toBe("swing_0");

    const julien_state = create_game_state(JULIEN, DUMMY);
    const julien_basic = get_ability(JULIEN, "basic_attack");
    julien_state.player.is_moving = true;
    apply_hit(julien_state.player, 1);
    start_swing(julien_state);
    expect(get_player_sprite(julien_state.player, julien_state.swing, julien_state.charge, julien_basic, julien_sprites)).toBe("draw");
  });

  it("shows hurt sprite on damage and clears after hurt_duration", () => {
    const state = create_game_state(COWEN, DUMMY);
    const basic = get_ability(COWEN, "basic_attack");
    apply_hit(state.player, 1);
    expect(state.player.hp).toBe(COWEN.hp - 1);
    expect(state.player.flash_timer).toBe(COWEN.hit_flash);
    expect(state.player.hurt_timer).toBe(COWEN.hurt_duration);
    expect(get_player_sprite(state.player, state.swing, state.charge, basic, cowen_sprites)).toBe("hurt");

    advance_time(state, new Set(), COWEN.hurt_duration + 0.02);
    expect(state.player.hurt_timer).toBe(0);
    expect(get_player_sprite(state.player, state.swing, state.charge, basic, cowen_sprites)).toBe("idle");
  });
});

describe("sound events and mute toggle", () => {
  it("emits sword_swing, dummy_hit, and dummy_respawn for Cowen", () => {
    const state = create_game_state(COWEN, DUMMY);
    state.player.x = state.dummy.x - 40;
    state.player.y = state.dummy.y;
    update_aim(state, state.dummy.x, state.dummy.y);

    start_swing(state);
    expect(drain_events(state)).toEqual([{ type: "sword_swing", volume: 1 }]);

    advance_time(state, new Set(), get_ability(COWEN, "basic_attack").windup.duration + 0.05);
    expect(drain_events(state).some((event) => event.type === "dummy_hit")).toBe(true);

    state.dummy.hp = 0;
    state.dummy.respawn_timer = 0.05;
    advance_time(state, new Set(), 0.1);
    expect(drain_events(state).some((event) => event.type === "dummy_respawn")).toBe(true);
  });

  it("emits bow_draw, arrow_release, and arrow_hit for Julien", () => {
    const state = create_game_state(JULIEN, DUMMY);
    state.player.x = state.dummy.x - 80;
    state.player.y = state.dummy.y;
    update_aim(state, state.dummy.x, state.dummy.y);

    start_swing(state);
    expect(drain_events(state).some((event) => event.type === "bow_draw")).toBe(true);

    advance_time(state, new Set(), get_ability(JULIEN, "basic_attack").windup.duration + 0.25);
    const types = drain_events(state).map((event) => event.type);
    expect(types).toContain("arrow_release");
    expect(types).toContain("arrow_hit");
  });

  it("emits alternating left/right footsteps on walk frame transitions only", () => {
    const state = create_game_state(COWEN, DUMMY);
    advance_time(state, new Set(), 0.3);
    expect(drain_events(state).filter((event) => event.type === "footstep")).toHaveLength(0);

    advance_time(state, new Set(["KeyD"]), COWEN.walk_cycle_duration);
    const footsteps = drain_events(state).filter((event) => event.type === "footstep");
    expect(footsteps.length).toBeGreaterThanOrEqual(2);
    expect(footsteps[0].is_left).toBe(true);
    expect(footsteps[1].is_left).toBe(false);
  });

  it("toggles mute state cleanly", () => {
    set_muted(false);
    expect(is_muted()).toBe(false);
    expect(toggle_mute()).toBe(true);
    expect(is_muted()).toBe(true);
    expect(toggle_mute()).toBe(false);
    expect(is_muted()).toBe(false);
  });
});

describe("slime enemy", () => {
  it("registers SLIME with all 9 valid 64x64 RGBA sprites outside PLAYABLE_CHARACTERS", () => {
    expect(CHARACTERS).toContain(SLIME);
    expect(PLAYABLE_CHARACTERS).not.toContain(SLIME);
    const sprite_dir = path.resolve("src/characters/slime");
    const expected_files = [
      "slime_idle.png",
      "slime_squash.png",
      "slime_hop.png",
      "slime_land.png",
      "slime_hurt.png",
      "slime_telegraph.png",
      "slime_lunge.png",
      "slime_back.png",
      "slime_death.png",
    ];
    for (const file of expected_files) {
      const full_path = path.join(sprite_dir, file);
      expect(fs.existsSync(full_path)).toBe(true);
      const buffer = fs.readFileSync(full_path);
      expect(buffer.readUInt32BE(16)).toBe(64);
      expect(buffer.readUInt32BE(20)).toBe(64);
      expect(buffer[25]).toBe(6);
    }
  });

  it("hops toward the player and emits slime_land on landing", () => {
    const state = create_game_state(COWEN, DUMMY, SLIME);
    const start_dist = Math.hypot(state.player.x - state.slime.x, state.player.y - state.slime.y);
    let saw_hop = false;
    let saw_land = false;
    for (let i = 0; i < 40; i += 1) {
      update_game_state(state, new Set(), 0.03);
      if (state.slime.phase === "hop") saw_hop = true;
      if (drain_events(state).some((event) => event.type === "slime_land")) saw_land = true;
    }
    const end_dist = Math.hypot(state.player.x - state.slime.x, state.player.y - state.slime.y);
    expect(saw_hop).toBe(true);
    expect(saw_land).toBe(true);
    expect(end_dist).toBeLessThan(start_dist);
  });

  it("telegraphs and lunges for 1 damage with knockback and invulnerability", () => {
    const state = create_game_state(COWEN, DUMMY, SLIME);
    state.slime.x = state.player.x - 40;
    state.slime.y = state.player.y;
    state.slime.phase = "pause";
    state.slime.phase_elapsed = SLIME.hop.pause_duration;

    update_game_state(state, new Set(), 0.02);
    expect(state.slime.phase).toBe("telegraph");

    const start_player_x = state.player.x;
    for (let i = 0; i < 35; i += 1) {
      update_game_state(state, new Set(), 0.02);
    }
    expect(state.player.hp).toBe(COWEN.hp - 1);
    expect(state.player.invuln_timer).toBeGreaterThan(0);
    expect(state.player.x).toBeGreaterThan(start_player_x);
    expect(drain_events(state).some((event) => event.type === "player_hurt")).toBe(true);
  });

  it("preserves player HP when switching characters with Tab", () => {
    const state = create_game_state(COWEN, DUMMY, SLIME);
    state.player.hp = 6;
    switch_character(state, JULIEN);
    expect(state.player.hp).toBe(6);
  });

  it("resets player, slime, and escalation to wave 1 when player HP reaches 0", () => {
    const state = create_game_state(COWEN, DUMMY, SLIME);
    state.player.hp = 1;
    state.slime.level = 3;
    state.slime.x = state.player.x - 10;
    state.slime.y = state.player.y;
    state.slime.phase = "lunge";
    state.slime.phase_elapsed = 0;
    state.slime.lunge_vx = 100;
    state.slime.lunge_vy = 0;
    state.slime.lunge_has_hit = false;

    update_game_state(state, new Set(), 0.02);
    expect(state.player.hp).toBe(COWEN.hp);
    expect(state.slime.level).toBe(0);
    expect(state.slime.hp).toBe(SLIME.hp);
  });

  it("can be killed by sword and arrows and escalates with capped speed on respawn", () => {
    const state = create_game_state(COWEN, DUMMY, SLIME);
    state.slime.x = state.player.x + 40;
    state.slime.y = state.player.y;
    state.slime.hp = 1;
    update_aim(state, state.slime.x, state.slime.y);
    start_swing(state);
    advance_time(state, new Set(), get_ability(COWEN, "basic_attack").windup.duration + 0.05);
    expect(state.slime.phase).toBe("dead");
    expect(drain_events(state).some((event) => event.type === "slime_death")).toBe(true);

    advance_time(state, new Set(), SLIME.respawn_delay + 0.2);
    expect(state.slime.phase).not.toBe("dead");
    expect(state.slime.level).toBe(1);
    expect(state.slime.max_hp).toBe(get_slime_max_hp(1, SLIME));
    expect(get_slime_speed_scale(20, SLIME)).toBeCloseTo(1.6, 5);
  });
});

describe("mannequin paper doll rig", () => {
  it("registers MANNEQUIN in PLAYABLE_CHARACTERS with 9 valid 64x64 RGBA PNGs", () => {
    expect(PLAYABLE_CHARACTERS).toContain(MANNEQUIN);
    const sprite_dir = path.resolve("src/characters/mannequin");
    const expected_files = [
      "head.png",
      "torso.png",
      "arm_back.png",
      "arm_front.png",
      "leg_back.png",
      "leg_front.png",
      "greatsword.png",
      "bow.png",
      "tunic.png",
    ];
    for (const file of expected_files) {
      const full_path = path.join(sprite_dir, file);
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
    expect(state.rig.tunic_index).toBe((start_tunic + 1) % MANNEQUIN.rig.tunic.variants.length);
    expect(state.player.walk_time).toBe(0.27);
  });

  it("swings legs and arms opposite when unarmed and holds weapon pose while walking", () => {
    const state = create_game_state(MANNEQUIN, DUMMY, SLIME);
    state.player.is_moving = true;
    state.player.walk_time = MANNEQUIN.walk_cycle_duration / 4;

    set_rig_weapon(state, "none");
    const unarmed_pose = compute_rig_pose(state.player, state.swing, state.rig);
    expect(unarmed_pose.parts.leg_front.angle).toBeCloseTo(-unarmed_pose.parts.leg_back.angle, 5);
    expect(Math.sign(unarmed_pose.parts.arm_front.angle)).toBe(-Math.sign(unarmed_pose.parts.leg_front.angle));

    set_rig_weapon(state, "greatsword");
    const armed_pose = compute_rig_pose(state.player, state.swing, state.rig);
    expect(armed_pose.parts.leg_front.angle).toBeCloseTo(unarmed_pose.parts.leg_front.angle, 5);
    expect(armed_pose.weapon?.id).toBe("greatsword");
  });

  it("attacks dummy and slime with greatsword and bow, and ignores unarmed clicks", () => {
    const state = create_game_state(MANNEQUIN, DUMMY, SLIME);
    state.player.x = state.dummy.x - 45;
    state.player.y = state.dummy.y;
    update_aim(state, state.dummy.x, state.dummy.y);

    set_rig_weapon(state, "greatsword");
    expect(start_swing(state)).toBe(true);
    advance_time(state, new Set(), MANNEQUIN.rig.weapons.greatsword.ability.windup.duration + 0.05);
    expect(state.dummy.hit_count).toBe(1);

    set_rig_weapon(state, "bow");
    expect(start_swing(state)).toBe(true);
    advance_time(state, new Set(), MANNEQUIN.rig.weapons.bow.ability.windup.duration + 0.2);
    expect(state.dummy.hit_count).toBe(2);

    set_rig_weapon(state, "none");
    expect(start_swing(state)).toBe(false);
  });

  it("toggles slime simulation on and off cleanly", () => {
    const state = create_game_state(COWEN, DUMMY, SLIME);
    const start_x = state.slime.x;
    expect(state.slime_enabled).toBe(true);
    expect(toggle_slime(state)).toBe(false);
    expect(state.slime_enabled).toBe(false);
    advance_time(state, new Set(), 0.6);
    expect(state.slime.x).toBe(start_x);
    expect(toggle_slime(state)).toBe(true);
  });

  it("harmonizes Cowen and Julien onto the shared rig with toggle_hero_rig", () => {
    expect(COWEN.rig_loadout).toEqual({ outfit: "cowen", weapon: "greatsword" });
    expect(JULIEN.rig_loadout).toEqual({ outfit: "julien", weapon: "bow" });

    const asset_paths = [
      "src/characters/rig/weapons/greatsword.png",
      "src/characters/rig/weapons/bow.png",
      "src/characters/rig/outfits/cowen/head.png",
      "src/characters/rig/outfits/cowen/torso.png",
      "src/characters/rig/outfits/cowen/arm.png",
      "src/characters/rig/outfits/cowen/leg.png",
      "src/characters/rig/outfits/julien/head.png",
      "src/characters/rig/outfits/julien/torso.png",
      "src/characters/rig/outfits/julien/arm.png",
      "src/characters/rig/outfits/julien/leg.png",
    ];
    for (const rel_path of asset_paths) {
      const full_path = path.resolve(rel_path);
      expect(fs.existsSync(full_path)).toBe(true);
      const buffer = fs.readFileSync(full_path);
      expect(buffer.readUInt32BE(16)).toBe(64);
      expect(buffer.readUInt32BE(20)).toBe(64);
      expect(buffer[25]).toBe(6);
    }

    const cowen_state = create_game_state(COWEN, DUMMY, SLIME);
    expect(cowen_state.use_rig_for_heroes).toBe(true);
    expect(toggle_hero_rig(cowen_state)).toBe(false);
    expect(toggle_hero_rig(cowen_state)).toBe(true);

    cowen_state.charge.phase = "active";
    cowen_state.charge.release_elapsed = 0.25;
    const spin_pose = compute_rig_pose(cowen_state.player, cowen_state.swing, cowen_state.charge, cowen_state.rig);
    expect(spin_pose.body_scale_x).toBe(1);
    expect(spin_pose.parts.arm_front.angle + spin_pose.weapon.angle).toBeCloseTo(Math.PI, 4);
    expect(spin_pose.weapon?.id).toBe("greatsword");

    const julien_state = create_game_state(JULIEN, DUMMY, SLIME);
    julien_state.charge.phase = "charging";
    julien_state.charge.elapsed = 0.3;
    const draw_pose = compute_rig_pose(julien_state.player, julien_state.swing, julien_state.charge, julien_state.rig);
    expect(draw_pose.weapon?.id).toBe("bow");
  });
});
