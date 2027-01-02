import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { CHARACTERS, DUMMY, MANNEQUIN, SLIME } from "./entities/index.js";
import { compute_rig_pose } from "./entities/character/character.js";
import { WEAPONS } from "./entities/weapons/index.js";
import { get_slime_max_hp, get_slime_speed_scale } from "./entities/slime/slime.js";
import { get_ability_duration, get_active_window, get_volley_angles, get_volley_shot_count } from "./combat.js";

const BASIC_ATTACK = WEAPONS.greatsword.basic_attack;
const CHARGE_ATTACK = WEAPONS.greatsword.charge_attack;
const SWING_DURATION = get_ability_duration(BASIC_ATTACK);
const { start: SWING_ACTIVE_START, end: SWING_ACTIVE_END } = get_active_window(BASIC_ATTACK);
const SWING_ARC_DEGREES = BASIC_ATTACK.arc_degrees;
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
import {
  compute_movement_vector,
  create_game_state,
  cycle_rig_tunic,
  drain_events,
  release_attack_hold,
  set_rig_weapon,
  start_attack_hold,
  start_swing,
  toggle_slime,
  update_aim,
  update_game_state,
} from "./game.js";
import { is_muted, set_muted, toggle_mute } from "./sound.js";
import { get_water_flow, HOME_MAP, STILL_FLOW, TILE } from "./world/maps.js";
import { BIOMES, BIOME_LIST, build_biome_buffer, is_water_tile, value_noise_2d } from "./world/tile_maker.js";
import { extract_water_overlay_data } from "./world/water_overlay.js";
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
    expect(state.player.x).toBe(MANNEQUIN.radius.x);
    expect(state.player.y).toBe(MANNEQUIN.radius.y);

    for (let i = 0; i < 200; i += 1) {
      update_game_state(state, new Set(["KeyD", "KeyS"]), 0.05);
    }
    expect(state.player.x).toBe(ROOM_WORLD_WIDTH - MANNEQUIN.radius.x);
    expect(state.player.y).toBe(ROOM_WORLD_HEIGHT - MANNEQUIN.radius.y);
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
    assert_valid_png(FLOOR_TILE, 64, 64);
    assert_valid_png(WALL_TILE, 64, 64);
  });

  it("registers character definitions with required fields, scale, anchor, and valid sprites", () => {
    expect(CHARACTERS.length).toBeGreaterThanOrEqual(2);
    expect(MANNEQUIN.scale).toBe(1);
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
  const swing_cooldown = WEAPONS.greatsword.basic_attack.cooldown;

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
    const scale = WEAPONS.greatsword.basic_attack.active.move_speed_scale;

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
    expect(WEAPONS.greatsword.basic_attack.cooldown).toBe(0.2);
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

describe("sound events and mute toggle", () => {
  it("emits sword_swing, dummy_hit, and dummy_respawn for greatsword", () => {
    const state = create_game_state(MANNEQUIN, DUMMY);
    state.player.x = state.dummy.x - 40;
    state.player.y = state.dummy.y;
    update_aim(state, state.dummy.x, state.dummy.y);

    start_swing(state);
    expect(drain_events(state)).toEqual([{ type: "sword_swing", volume: 1 }]);

    advance_time(state, new Set(), WEAPONS.greatsword.basic_attack.windup.duration + 0.05);
    expect(drain_events(state).some((event) => event.type === "dummy_hit")).toBe(true);

    state.dummy.hp = 0;
    state.dummy.respawn_timer = 0.05;
    advance_time(state, new Set(), 0.1);
    expect(drain_events(state).some((event) => event.type === "dummy_respawn")).toBe(true);
  });

  it("emits bow_draw, arrow_release, and arrow_hit for bow", () => {
    const state = (() => {
      const s = create_game_state(MANNEQUIN, DUMMY);
      set_rig_weapon(s, "bow");
      return s;
    })();
    state.player.x = state.dummy.x - 80;
    state.player.y = state.dummy.y;
    update_aim(state, state.dummy.x, state.dummy.y);

    start_swing(state);
    expect(drain_events(state).some((event) => event.type === "bow_draw")).toBe(true);

    advance_time(state, new Set(), WEAPONS.bow.basic_attack.windup.duration + 0.25);
    const types = drain_events(state).map((event) => event.type);
    expect(types).toContain("arrow_release");
    expect(types).toContain("arrow_hit");
  });

  it("emits alternating left/right footsteps on walk frame transitions only", () => {
    const state = create_game_state(MANNEQUIN, DUMMY);
    advance_time(state, new Set(), 0.3);
    expect(drain_events(state).filter((event) => event.type === "footstep")).toHaveLength(0);

    advance_time(state, new Set(["KeyD"]), MANNEQUIN.walk_cycle_duration);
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
  it("registers SLIME with all 9 valid 64x64 RGBA sprites", () => {
    expect(CHARACTERS).toContain(SLIME);
    const sprite_dir = path.resolve("src/entities/slime");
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
    const state = create_game_state(MANNEQUIN, DUMMY, SLIME);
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
    const state = create_game_state(MANNEQUIN, DUMMY, SLIME);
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
    expect(state.player.hp).toBe(MANNEQUIN.hp - 1);
    expect(state.player.invuln_timer).toBeGreaterThan(0);
    expect(state.player.x).toBeGreaterThan(start_player_x);
    expect(drain_events(state).some((event) => event.type === "player_hurt")).toBe(true);
  });

  it("resets player, slime, and escalation to wave 1 when player HP reaches 0", () => {
    const state = create_game_state(MANNEQUIN, DUMMY, SLIME);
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
    expect(state.player.hp).toBe(MANNEQUIN.hp);
    expect(state.slime.level).toBe(0);
    expect(state.slime.hp).toBe(SLIME.hp);
  });

  it("can be killed by sword and arrows and escalates with capped speed on respawn", () => {
    const state = create_game_state(MANNEQUIN, DUMMY, SLIME);
    state.slime.x = state.player.x + 40;
    state.slime.y = state.player.y;
    state.slime.hp = 1;
    update_aim(state, state.slime.x, state.slime.y);
    start_swing(state);
    advance_time(state, new Set(), WEAPONS.greatsword.basic_attack.windup.duration + 0.05);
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
    expect(state.rig.tunic_index).toBe((start_tunic + 1) % MANNEQUIN.rig.tunic.variants.length);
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

  it("toggles slime simulation on and off cleanly", () => {
    const state = create_game_state(MANNEQUIN, DUMMY, SLIME);
    const start_x = state.slime.x;
    expect(state.slime_enabled).toBe(true);
    expect(toggle_slime(state)).toBe(false);
    expect(state.slime_enabled).toBe(false);
    advance_time(state, new Set(), 0.6);
    expect(state.slime.x).toBe(start_x);
    expect(toggle_slime(state)).toBe(true);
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
    expect(spin_pose.parts.arm_front.angle + spin_pose.weapon.angle).toBeCloseTo(0.15, 4);
  });
});

describe("procedural ground tile maker", () => {
  it("defines dirt, meadow, and forest biomes with 4-color palettes and valid motif_density", () => {
    for (const key of ["dirt", "meadow", "forest"]) {
      const biome = BIOMES[key];
      expect(biome.palette).toHaveLength(4);
      expect(biome.motif_density).toBeGreaterThan(0);
      expect(biome.motif_density).toBeLessThanOrEqual(1);
    }
  });

  it("computes deterministic smooth value noise within [-1, 1]", () => {
    for (let y = 0; y < 20; y += 1) {
      for (let x = 0; x < 20; x += 1) {
        const a = value_noise_2d(x * 0.17, y * 0.19, 7);
        const b = value_noise_2d(x * 0.17, y * 0.19, 7);
        expect(a).toBe(b);
        expect(a).toBeGreaterThanOrEqual(-1);
        expect(a).toBeLessThanOrEqual(1);
      }
    }
  });

  it("produces an identical biome buffer across runs on HOME_MAP", () => {
    const tile_h = Math.round(64 * PROJECTION_Y);
    const first = build_biome_buffer(HOME_MAP, tile_h);
    const second = build_biome_buffer(HOME_MAP, tile_h);
    expect(first.biome_buf.length).toBe(HOME_MAP.cols * 64 * HOME_MAP.rows * tile_h);
    expect(first.biome_buf).toEqual(second.biome_buf);
  });

  it("defines water_deep and water_shallow surfaces without weaves or motifs", () => {
    for (const key of ["water_deep", "water_shallow"]) {
      const surface = BIOMES[key];
      expect(surface.is_water).toBe(true);
      expect(surface.palette).toHaveLength(4);
      expect(surface.weave_type).toBeNull();
      expect(surface.motifs).toEqual([]);
      expect(surface.border_style).toBe("soft");
    }
  });

  it("matches water_mask to biome_buf, locks bridge rows, and jogs non-bridge banks", () => {
    expect(HOME_MAP.grid[15][10]).toBe(TILE.GRASS);
    expect(HOME_MAP.grid[15][11]).toBe(TILE.GRASS);

    const tile_h = Math.round(64 * PROJECTION_Y);
    const width = HOME_MAP.cols * 64;
    const { biome_buf, water_mask } = build_biome_buffer(HOME_MAP, tile_h);

    let mask_mismatches = 0;
    let bridge_mismatches = 0;
    let jogged_diff_count = 0;
    const bridge_start_y = 8 * tile_h - 8;
    const bridge_end_y = 9 * tile_h + 8;

    for (let y = 0; y < HOME_MAP.rows * tile_h; y += 1) {
      const r = Math.floor(y / tile_h);
      const is_bridge_band = y >= bridge_start_y && y < bridge_end_y;
      for (let x = 0; x < width; x += 1) {
        const idx = y * width + x;
        const is_water_biome = Boolean(BIOME_LIST[biome_buf[idx]].is_water);
        const mask_val = water_mask[idx] === 1;
        if (is_water_biome !== mask_val) mask_mismatches += 1;

        const c = Math.floor(x / 64);
        const raw_water = is_water_tile(HOME_MAP, c, r);
        if (is_bridge_band && mask_val !== raw_water) bridge_mismatches += 1;
        if (!is_bridge_band && mask_val !== raw_water) jogged_diff_count += 1;
      }
    }

    expect(mask_mismatches).toBe(0);
    expect(bridge_mismatches).toBe(0);
    expect(jogged_diff_count).toBeGreaterThan(0);
  });

  it("clamps out-of-bounds water lookups so rivers do not cap at map edges", () => {
    expect(is_water_tile(HOME_MAP, 11, -1)).toBe(true);
    expect(is_water_tile(HOME_MAP, 11, HOME_MAP.rows)).toBe(false);

    const tile_h = Math.round(64 * PROJECTION_Y);
    const { water_mask } = build_biome_buffer(HOME_MAP, tile_h);
    // Row 0, col 11 is deep river — top edge pixel stays water
    expect(water_mask[11 * 64 + 32]).toBe(1);
  });

  it("excludes water from land blending so forest banks have no phantom meadow strip", () => {
    const tile_h = Math.round(64 * PROJECTION_Y);
    const width = HOME_MAP.cols * 64;
    const { biome_buf, water_mask } = build_biome_buffer(HOME_MAP, tile_h);

    let meadow_in_forest_bank = 0;
    for (const [r, c] of [
      [0, 10],
      [0, 13],
    ]) {
      for (let ly = 0; ly < tile_h; ly += 1) {
        const row_off = (r * tile_h + ly) * width;
        for (let lx = 0; lx < 64; lx += 1) {
          const idx = row_off + c * 64 + lx;
          if (water_mask[idx] === 1) continue;
          if (biome_buf[idx] === BIOMES.meadow.id) meadow_in_forest_bank += 1;
        }
      }
    }
    expect(meadow_in_forest_bank).toBe(0);
  });

  it("enforces 16px map-border and tile-corner dead-zones with zero bank jog", () => {
    const tile_h = Math.round(64 * PROJECTION_Y);
    const width = HOME_MAP.cols * 64;
    const height = HOME_MAP.rows * tile_h;
    const { water_mask } = build_biome_buffer(HOME_MAP, tile_h);

    let border_mismatches = 0;
    for (let y = 0; y < height; y += 1) {
      const r = Math.floor(y / tile_h);
      const is_border_y = y < 16 || y >= height - 16;
      for (let x = 0; x < width; x += 1) {
        if (!is_border_y && x >= 16 && x < width - 16) continue;
        const c = Math.floor(x / 64);
        const expected = is_water_tile(HOME_MAP, c, r) ? 1 : 0;
        if (water_mask[y * width + x] !== expected) border_mismatches += 1;
      }
    }
    expect(border_mismatches).toBe(0);

    // Tile vertex (10, 2) is a real water/land corner where the river steps west
    let corner_mismatches = 0;
    const corner_x = 10 * 64;
    const corner_y = 2 * tile_h;
    for (let y = corner_y - 15; y < corner_y + 16; y += 1) {
      const r = Math.floor(y / tile_h);
      for (let x = corner_x - 15; x < corner_x + 16; x += 1) {
        const c = Math.floor(x / 64);
        const expected = is_water_tile(HOME_MAP, c, r) ? 1 : 0;
        if (water_mask[y * width + x] !== expected) corner_mismatches += 1;
      }
    }
    expect(corner_mismatches).toBe(0);
  });

  it("produces a stepped dither transition between water_deep and water_shallow", () => {
    const tile_h = Math.round(64 * PROJECTION_Y);
    const { biome_buf, second_buf, margin_buf } = build_biome_buffer(HOME_MAP, tile_h);
    const deep_id = BIOMES.water_deep.id;
    const shallow_id = BIOMES.water_shallow.id;

    let deep_count = 0;
    let shallow_count = 0;
    let seam_count = 0;
    for (let i = 0; i < biome_buf.length; i += 1) {
      const a = biome_buf[i];
      const b = second_buf[i];
      if (a === deep_id) deep_count += 1;
      if (a === shallow_id) shallow_count += 1;
      if (((a === deep_id && b === shallow_id) || (a === shallow_id && b === deep_id)) && margin_buf[i] < 0.14) {
        seam_count += 1;
      }
    }

    expect(deep_count).toBeGreaterThan(0);
    expect(shallow_count).toBeGreaterThan(0);
    expect(seam_count).toBeGreaterThan(0);
  });

  it("marks liquid surfaces with isLiquid and decouples default-still flow", () => {
    expect(BIOMES.water_deep.isLiquid).toBe(true);
    expect(BIOMES.water_shallow.isLiquid).toBe(true);
    expect(BIOMES.dirt.isLiquid).toBe(false);
    expect(BIOMES.meadow.isLiquid).toBe(false);
    expect(BIOMES.forest.isLiquid).toBe(false);

    expect(get_water_flow({}, 0, 0)).toEqual(STILL_FLOW);
    expect(get_water_flow(HOME_MAP, 10, 5)).toEqual({ flowX: 0, flowY: 1, sway: 0 });
    expect(get_water_flow(HOME_MAP, 10, 13)).toEqual({ flowX: 0, flowY: 0.35, sway: 1 });
  });

  it("extracts sparse liquid overlay anchors, shorelines, and bridge flecks inside water_mask", () => {
    const tile_h = Math.round(64 * PROJECTION_Y);
    const width = HOME_MAP.cols * 64;
    const height = HOME_MAP.rows * tile_h;
    const buffers = build_biome_buffer(HOME_MAP, tile_h);
    const surface = { ...buffers, width, height, tile_h };
    const overlay = extract_water_overlay_data(HOME_MAP, surface);

    expect(overlay.anchors.length).toBeGreaterThan(0);
    expect(overlay.north_bands.length).toBeGreaterThan(0);
    expect(overlay.impact_shore.length).toBeGreaterThan(0);
    expect(overlay.bridge_flecks.length).toBeGreaterThan(0);
    expect(overlay.side_shore).toBeUndefined();

    for (const anchor of overlay.anchors) {
      expect(surface.water_mask[anchor.y * width + anchor.x]).toBe(1);
    }
  });
});
