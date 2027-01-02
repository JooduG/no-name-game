import { describe, expect, it } from "vite-plus/test";
import { DUMMY, MANNEQUIN } from "./entities/index.ts";
import { WEAPONS } from "./entities/weapons/index.ts";
import { start_swing, update_game_state } from "./game.ts";
import { create_game_state, drain_events, set_rig_weapon, update_aim, type GameState } from "./game_state.ts";
import { is_muted, set_muted, toggle_mute } from "./sound.ts";

function advance_time(state: GameState, pressed_keys: Set<string>, seconds: number) {
  let remaining = seconds;
  while (remaining > 0) {
    const step = Math.min(remaining, 0.01);
    update_game_state(state, pressed_keys, step);
    remaining -= step;
  }
}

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
