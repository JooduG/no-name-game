<script>
  import { COWEN, DUMMY, PLAYABLE_CHARACTERS, SLIME } from "./characters/index.js";
  import {
    cancel_attack_hold,
    create_game_state,
    cycle_rig_tunic,
    drain_events,
    release_attack_hold,
    set_rig_weapon,
    start_attack_hold,
    switch_character,
    toggle_ghost_overlay,
    toggle_hero_rig,
    toggle_slime,
    update_aim,
    update_game_state,
  } from "./game.js";
  import { load_game_sprites, render_game } from "./render.js";
  import {
    destroy_audio,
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
  } from "./sound.js";
  import { client_to_world, compute_camera } from "./world/world.js";

  let canvas_element = $state(null);
  let slime_enabled = $state(true);
  let active_state = null;

  function handle_toggle_slime() {
    if (!active_state) return;
    slime_enabled = toggle_slime(active_state);
  }

  $effect(() => {
    const canvas = canvas_element;
    if (!canvas) return;

    const context = canvas.getContext("2d");
    const state = create_game_state(COWEN, DUMMY, SLIME);
    active_state = state;
    slime_enabled = state.slime_enabled;
    const pressed_keys = new Set();
    let frame_id = 0;
    let previous_time = performance.now();
    let last_pointer = null;
    let sprites = null;
    let is_cancelled = false;

    function resize_canvas() {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      context.imageSmoothingEnabled = false;
    }

    function get_camera() {
      return compute_camera(state.player, canvas.width, canvas.height);
    }

    function handle_key_down(event) {
      unlock_audio();
      if (event.code === "KeyM") {
        toggle_mute();
        return;
      }
      if (event.code === "Tab") {
        event.preventDefault();
        const current_index = PLAYABLE_CHARACTERS.findIndex((hero) => hero.id === state.player.def.id);
        const next_hero = PLAYABLE_CHARACTERS[(current_index + 1) % PLAYABLE_CHARACTERS.length];
        switch_character(state, next_hero);
        return;
      }
      if (state.player.def.rig_loadout && event.code === "KeyR") {
        toggle_hero_rig(state);
        return;
      }
      if (state.player.def.rig_loadout && event.code === "KeyG") {
        toggle_ghost_overlay(state);
        return;
      }
      if (state.player.def.rig) {
        if (event.code === "Digit1") {
          set_rig_weapon(state, "greatsword");
          return;
        }
        if (event.code === "Digit2") {
          set_rig_weapon(state, "bow");
          return;
        }
        if (event.code === "Digit3") {
          set_rig_weapon(state, "none");
          return;
        }
        if (event.code === "KeyT") {
          cycle_rig_tunic(state);
          return;
        }
      }
      if (event.code === "KeyW" || event.code === "KeyA" || event.code === "KeyS" || event.code === "KeyD") {
        pressed_keys.add(event.code);
      }
    }

    function handle_pointer_move(event) {
      last_pointer = { x: event.clientX, y: event.clientY };
      const world = client_to_world(event.clientX, event.clientY, canvas.getBoundingClientRect(), get_camera());
      update_aim(state, world.x, world.y);
    }

    function handle_pointer_down(event) {
      unlock_audio();
      if (event.button !== 0) return;
      last_pointer = { x: event.clientX, y: event.clientY };
      const world = client_to_world(event.clientX, event.clientY, canvas.getBoundingClientRect(), get_camera());
      update_aim(state, world.x, world.y);
      start_attack_hold(state);
    }

    function handle_pointer_up(event) {
      if (event.button !== 0) return;
      if (last_pointer) {
        const world = client_to_world(last_pointer.x, last_pointer.y, canvas.getBoundingClientRect(), get_camera());
        update_aim(state, world.x, world.y);
      }
      release_attack_hold(state);
    }

    function handle_key_up(event) {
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

    function tick(now) {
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

    load_game_sprites(PLAYABLE_CHARACTERS, DUMMY, SLIME).then((loaded_sprites) => {
      if (is_cancelled) return;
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

<canvas bind:this={canvas_element} class="game-canvas" aria-label="Game canvas"></canvas>
<button type="button" class="slime-toggle" onclick={handle_toggle_slime} onpointerdown={(event) => event.stopPropagation()}>
  Slime: {slime_enabled ? "On" : "Off"}
</button>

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

  .slime-toggle {
    position: fixed;
    top: 12px;
    right: 16px;
    padding: 5px 10px;
    background: #1f2533;
    color: #cfd6e4;
    border: 1px solid #3c465c;
    border-radius: 4px;
    font:
      13px ui-monospace,
      SFMono-Regular,
      Menlo,
      monospace;
    cursor: pointer;
  }

  .slime-toggle:hover {
    background: #2b3346;
  }
</style>
