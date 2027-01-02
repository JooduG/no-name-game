<script lang="ts">
  import { DUMMY, MANNEQUIN, SLIME } from "./entities/index.ts";
  import { WEAPON_LIST } from "./entities/weapons/index.ts";
  import { cancel_attack_hold, release_attack_hold, start_attack_hold, update_game_state } from "./game.ts";
  import { create_game_state, cycle_rig_tunic, drain_events, set_rig_weapon, toggle_slime, update_aim, type GameState } from "./game_state.ts";
  import { render_game } from "./render.ts";
  import { load_game_sprites, type GameSprites } from "./render_sprites.ts";
  import {
    destroy_audio,
    is_muted,
    play_arrow_release,
    play_bow_draw,
    play_dummy_hit,
    play_dummy_respawn,
    play_footstep,
    play_player_hurt,
    play_slime_death,
    play_slime_land,
    play_sword_swing,
    toggle_mute,
    unlock_audio,
  } from "./sound.ts";
  import { get_map } from "./world/maps.ts";
  import { client_to_world, compute_camera } from "./world/world.ts";

  let canvas_element = $state<HTMLCanvasElement | null>(null);
  let slime_enabled = $state(false);
  let weapon_name = $state(WEAPON_LIST[0].name);
  let tunic_name = $state(MANNEQUIN.rig?.tunic?.variants[0]?.name ?? "Bare");
  let sound_muted = $state(is_muted());
  let active_state: GameState | null = null;

  function sync_hud() {
    if (!active_state) return;
    slime_enabled = active_state.slime_enabled;
    const current_weapon = WEAPON_LIST.find((weapon) => weapon.id === active_state?.rig.weapon) ?? WEAPON_LIST[0];
    weapon_name = current_weapon.name;
    tunic_name = active_state.player.def.rig?.tunic?.variants[active_state.rig.tunic_index ?? 0]?.name ?? "Bare";
    sound_muted = is_muted();
  }

  function handle_toggle_slime() {
    if (!active_state) return;
    toggle_slime(active_state);
    sync_hud();
  }

  function handle_cycle_weapon() {
    if (!active_state) return;
    const current_index = WEAPON_LIST.findIndex((weapon) => weapon.id === active_state?.rig.weapon);
    const next_weapon = WEAPON_LIST[(current_index + 1) % WEAPON_LIST.length];
    set_rig_weapon(active_state, next_weapon.id);
    sync_hud();
  }

  function handle_cycle_tunic() {
    if (!active_state) return;
    cycle_rig_tunic(active_state);
    sync_hud();
  }

  function handle_toggle_mute() {
    unlock_audio();
    toggle_mute();
    sync_hud();
  }

  function handle_context_menu(event: MouseEvent) {
    event.preventDefault();
  }

  $effect(() => {
    const canvas = canvas_element;
    if (!canvas) return;

    const context = canvas.getContext("2d");
    if (!context) return;
    const state = create_game_state(MANNEQUIN, DUMMY, SLIME, "home");
    active_state = state;
    slime_enabled = state.slime_enabled;
    const pressed_keys = new Set<string>();
    let frame_id = 0;
    let previous_time = performance.now();
    let last_pointer: { x: number; y: number } | null = null;
    let sprites: GameSprites | null = null;
    let is_cancelled = false;

    function resize_canvas() {
      if (!canvas || !context) return;
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      context.imageSmoothingEnabled = false;
    }

    function get_camera() {
      const active_map = state.map_id ? get_map(state.map_id) : null;
      return compute_camera(state.player, canvas?.width ?? window.innerWidth, canvas?.height ?? window.innerHeight, undefined, active_map);
    }

    function handle_key_down(event: KeyboardEvent) {
      unlock_audio();
      if (event.code === "KeyM") {
        toggle_mute();
        sync_hud();
        return;
      }
      if (event.code === "Tab") {
        event.preventDefault();
        const current_index = WEAPON_LIST.findIndex((weapon) => weapon.id === state.rig.weapon);
        const next_weapon = WEAPON_LIST[(current_index + 1) % WEAPON_LIST.length];
        set_rig_weapon(state, next_weapon.id);
        sync_hud();
        return;
      }
      if (event.code.startsWith("Digit")) {
        const index = Number(event.code.slice(5)) - 1;
        const weapon = WEAPON_LIST[index];
        if (weapon) {
          set_rig_weapon(state, weapon.id);
          sync_hud();
          return;
        }
      }
      if (event.code === "KeyT") {
        cycle_rig_tunic(state);
        sync_hud();
        return;
      }
      if (event.code === "KeyW" || event.code === "KeyA" || event.code === "KeyS" || event.code === "KeyD") {
        pressed_keys.add(event.code);
      }
    }

    function handle_pointer_move(event: PointerEvent) {
      if (!canvas) return;
      last_pointer = { x: event.clientX, y: event.clientY };
      const world = client_to_world(event.clientX, event.clientY, canvas.getBoundingClientRect(), get_camera());
      update_aim(state, world.x, world.y);
    }

    function handle_pointer_down(event: PointerEvent) {
      if (!canvas) return;
      unlock_audio();
      if (event.button !== 0) return;
      last_pointer = { x: event.clientX, y: event.clientY };
      const world = client_to_world(event.clientX, event.clientY, canvas.getBoundingClientRect(), get_camera());
      update_aim(state, world.x, world.y);
      start_attack_hold(state);
    }

    function handle_pointer_up(event: PointerEvent) {
      if (!canvas) return;
      if (event.button !== 0) return;
      if (last_pointer) {
        const world = client_to_world(last_pointer.x, last_pointer.y, canvas.getBoundingClientRect(), get_camera());
        update_aim(state, world.x, world.y);
      }
      release_attack_hold(state);
    }

    function handle_key_up(event: KeyboardEvent) {
      pressed_keys.delete(event.code);
    }

    function handle_blur() {
      pressed_keys.clear();
      cancel_attack_hold(state);
    }

    function flush_sound_events() {
      for (const event of drain_events(state)) {
        if (event.type === "sword_swing") play_sword_swing(event.volume);
        else if (event.type === "dummy_hit") play_dummy_hit(1, event.strength);
        else if (event.type === "arrow_hit") play_dummy_hit(0.65, 0.8);
        else if (event.type === "player_hurt") play_player_hurt(1);
        else if (event.type === "footstep") play_footstep(1, event.is_left);
        else if (event.type === "dummy_respawn") play_dummy_respawn(1);
        else if (event.type === "bow_draw") play_bow_draw(event.volume);
        else if (event.type === "arrow_release") play_arrow_release(event.volume);
        else if (event.type === "slime_land") play_slime_land(0.8);
        else if (event.type === "slime_death") play_slime_death(1);
      }
    }

    function tick(now: number) {
      if (!canvas || !context) return;
      const delta_seconds = (now - previous_time) / 1000;
      previous_time = now;

      if (last_pointer) {
        const world = client_to_world(last_pointer.x, last_pointer.y, canvas.getBoundingClientRect(), get_camera());
        update_aim(state, world.x, world.y);
      }
      update_game_state(state, pressed_keys, delta_seconds);
      flush_sound_events();
      render_game(context, state, sprites, get_camera());
      frame_id = requestAnimationFrame(tick);
    }

    resize_canvas();
    window.addEventListener("resize", resize_canvas);
    window.addEventListener("keydown", handle_key_down);
    window.addEventListener("keyup", handle_key_up);
    window.addEventListener("blur", handle_blur);
    window.addEventListener("pointerup", handle_pointer_up);
    window.addEventListener("pagehide", destroy_audio);
    canvas.addEventListener("pointermove", handle_pointer_move);
    canvas.addEventListener("pointerdown", handle_pointer_down);

    load_game_sprites(MANNEQUIN, DUMMY, SLIME).then((loaded_sprites) => {
      if (is_cancelled || !context) return;
      sprites = loaded_sprites;
      previous_time = performance.now();
      render_game(context, state, sprites, get_camera());
      frame_id = requestAnimationFrame(tick);
    });

    return () => {
      is_cancelled = true;
      cancelAnimationFrame(frame_id);
      destroy_audio();
      window.removeEventListener("resize", resize_canvas);
      window.removeEventListener("keydown", handle_key_down);
      window.removeEventListener("keyup", handle_key_up);
      window.removeEventListener("blur", handle_blur);
      window.removeEventListener("pointerup", handle_pointer_up);
      window.removeEventListener("pagehide", destroy_audio);
      canvas.removeEventListener("pointermove", handle_pointer_move);
      canvas.removeEventListener("pointerdown", handle_pointer_down);
    };
  });
</script>

<canvas bind:this={canvas_element} class="game-canvas" aria-label="Game canvas" oncontextmenu={handle_context_menu}></canvas>
<div class="hud-controls" role="group" aria-label="Game controls" onpointerdown={(event) => event.stopPropagation()} oncontextmenu={handle_context_menu}>
  <button type="button" class="hud-button" onclick={handle_cycle_weapon}>Weapon: {weapon_name} [Tab / 1/2/3]</button>
  <button type="button" class="hud-button" onclick={handle_cycle_tunic}>Tunic: {tunic_name} [T]</button>
  <button type="button" class="hud-button" onclick={handle_toggle_mute}>{sound_muted ? "Muted" : "Sound"} [M]</button>
  <button type="button" class="hud-button" onclick={handle_toggle_slime}>Slime: {slime_enabled ? "On" : "Off"}</button>
</div>

<style>
  :global(body) {
    margin: 0;
    overflow: hidden;
    background: #14171f;
    color: #e8ecf2;
    font-family: system-ui, sans-serif;
  }

  .game-canvas {
    display: block;
    width: 100vw;
    height: 100vh;
    image-rendering: pixelated;
    cursor: crosshair;
  }

  .hud-controls {
    position: fixed;
    top: 8px;
    right: 12px;
    display: flex;
    gap: 6px;
    align-items: center;
  }

  .hud-button {
    padding: 4px 10px;
    background: rgba(25, 31, 44, 0.88);
    color: #e4eaf4;
    border: 1px solid rgba(140, 160, 195, 0.38);
    border-radius: 4px;
    font:
      13px ui-monospace,
      SFMono-Regular,
      Menlo,
      monospace;
    cursor: pointer;
  }

  .hud-button:hover {
    background: rgba(43, 51, 70, 0.95);
  }
</style>
