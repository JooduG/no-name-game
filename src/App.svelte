<script>
  import { SvelteSet } from "svelte/reactivity";
  import { COWEN, DUMMY } from "./characters/index.js";
  import { cancel_attack_hold, create_game_state, release_attack_hold, start_attack_hold, update_aim, update_game_state } from "./game.js";
  import { load_game_sprites, render_game } from "./render.js";
  import { client_to_world, compute_camera } from "./world/world.js";

  let canvas_element = null;

  $effect(() => {
    if (!canvas_element) return;

    const context = canvas_element.getContext("2d");
    const state = create_game_state(COWEN, DUMMY);
    const pressed_keys = new SvelteSet();
    let frame_id = 0;
    let previous_time = performance.now();
    let last_pointer = null;
    let sprites = null;
    let is_cancelled = false;

    function resize_canvas() {
      canvas_element.width = window.innerWidth;
      canvas_element.height = window.innerHeight;
      context.imageSmoothingEnabled = false;
    }

    function get_camera() {
      return compute_camera(state.player, canvas_element.width, canvas_element.height);
    }

    function handle_key_down(event) {
      if (event.code === "KeyW" || event.code === "KeyA" || event.code === "KeyS" || event.code === "KeyD") {
        pressed_keys.add(event.code);
      }
    }

    function handle_pointer_move(event) {
      last_pointer = { x: event.clientX, y: event.clientY };
      const world = client_to_world(event.clientX, event.clientY, canvas_element.getBoundingClientRect(), get_camera());
      update_aim(state, world.x, world.y);
    }

    function handle_pointer_down(event) {
      if (event.button !== 0) return;
      last_pointer = { x: event.clientX, y: event.clientY };
      const world = client_to_world(event.clientX, event.clientY, canvas_element.getBoundingClientRect(), get_camera());
      update_aim(state, world.x, world.y);
      start_attack_hold(state);
    }

    function handle_pointer_up(event) {
      if (event.button !== 0) return;
      if (last_pointer) {
        const world = client_to_world(last_pointer.x, last_pointer.y, canvas_element.getBoundingClientRect(), get_camera());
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

    function tick(now) {
      const delta_seconds = (now - previous_time) / 1000;
      previous_time = now;

      const camera = get_camera();
      if (last_pointer) {
        const world = client_to_world(last_pointer.x, last_pointer.y, canvas_element.getBoundingClientRect(), camera);
        update_aim(state, world.x, world.y);
      }
      update_game_state(state, pressed_keys, delta_seconds);
      render_game(context, state, sprites, camera);
      frame_id = requestAnimationFrame(tick);
    }

    resize_canvas();
    window.addEventListener("resize", resize_canvas);
    window.addEventListener("keydown", handle_key_down);
    window.addEventListener("keyup", handle_key_up);
    window.addEventListener("blur", handle_blur);
    window.addEventListener("pointerup", handle_pointer_up);
    canvas_element.addEventListener("pointermove", handle_pointer_move);
    canvas_element.addEventListener("pointerdown", handle_pointer_down);

    load_game_sprites(COWEN, DUMMY).then((loaded_sprites) => {
      if (is_cancelled) return;
      sprites = loaded_sprites;
      previous_time = performance.now();
      render_game(context, state, sprites, get_camera());
      frame_id = requestAnimationFrame(tick);
    });

    return () => {
      is_cancelled = true;
      cancelAnimationFrame(frame_id);
      window.removeEventListener("resize", resize_canvas);
      window.removeEventListener("keydown", handle_key_down);
      window.removeEventListener("keyup", handle_key_up);
      window.removeEventListener("blur", handle_blur);
      window.removeEventListener("pointerup", handle_pointer_up);
      canvas_element.removeEventListener("pointermove", handle_pointer_move);
      canvas_element.removeEventListener("pointerdown", handle_pointer_down);
    };
  });
</script>

<canvas bind:this={canvas_element} class="game-canvas" aria-label="Game canvas"></canvas>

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
</style>
