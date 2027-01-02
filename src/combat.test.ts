import { describe, expect, it } from "vite-plus/test";
import { get_ability_duration, get_active_window } from "./combat.ts";
import { DUMMY } from "./entities/index.ts";
import { WEAPONS } from "./entities/weapons/index.ts";
import { start_swing, update_game_state } from "./game.ts";
import { create_game_state, update_aim } from "./game_state.ts";
import { ROOM_WORLD_WIDTH } from "./world/world.ts";

const BASIC_ATTACK = WEAPONS.greatsword.basic_attack;
const SWING_DURATION = get_ability_duration(BASIC_ATTACK);
const { start: SWING_ACTIVE_START, end: SWING_ACTIVE_END } = get_active_window(BASIC_ATTACK);
const SWING_ARC_DEGREES = BASIC_ATTACK.arc_degrees;

function advance_time(state: Parameters<typeof update_game_state>[0], pressed_keys: Set<string>, seconds: number) {
  let remaining = seconds;
  while (remaining > 0) {
    const step = Math.min(remaining, 0.01);
    update_game_state(state, pressed_keys, step);
    remaining -= step;
  }
}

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
