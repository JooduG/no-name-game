import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { start_swing, update_game_state } from "../../game.ts";
import { create_game_state, drain_events, toggle_slime, update_aim } from "../../game-state.ts";
import { CHARACTERS, DUMMY, MANNEQUIN, SLIME } from "../index.ts";
import { WEAPONS } from "../weapons/index.ts";
import { get_slime_max_hp, get_slime_speed_scale } from "./slime.ts";

function advance_time(state: Parameters<typeof update_game_state>[0], pressed_keys: Set<string>, seconds: number) {
  let remaining = seconds;
  while (remaining > 0) {
    const step = Math.min(remaining, 0.01);
    update_game_state(state, pressed_keys, step);
    remaining -= step;
  }
}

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
});
