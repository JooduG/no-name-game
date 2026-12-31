<script>
  import { SvelteSet } from "svelte/reactivity";
  import { DUMMY, HERO } from "./characters/index.js";
  import { create_game_state, start_swing, update_aim, update_game_state } from "./game.js";
  import { load_game_sprites, render_game } from "./render.js";
  import { CANVAS_HEIGHT, CANVAS_WIDTH, client_to_world } from "./world.js";

  let canvas_element = null;

  $effect(() => {
    if (!canvas_element) return;

    const context = canvas_element.getContext("2d");
    context.imageSmoothingEnabled = false;

    const state = create_game_state(HERO, DUMMY);
    const pressed_keys = new SvelteSet();
    let frame_id = 0;
    let previous_time = performance.now();
    let mouse_world = null;
    let sprites = null;
    let is_cancelled = false;

    function handle_key_down(event) {
      if (event.code === "KeyW" || event.code === "KeyA" || event.code === "KeyS" || event.code === "KeyD") {
        pressed_keys.add(event.code);
      }
    }

    function handle_pointer_move(event) {
      mouse_world = client_to_world(event.clientX, event.clientY, canvas_element.getBoundingClientRect());
      update_aim(state, mouse_world.x, mouse_world.y);
    }

    function handle_pointer_down(event) {
      if (event.button !== 0) return;
      mouse_world = client_to_world(event.clientX, event.clientY, canvas_element.getBoundingClientRect());
      update_aim(state, mouse_world.x, mouse_world.y);
      start_swing(state);
    }

    function handle_key_up(event) {
      pressed_keys.delete(event.code);
    }

    function handle_blur() {
      pressed_keys.clear();
    }

    function tick(now) {
      const delta_seconds = (now - previous_time) / 1000;
      previous_time = now;

      if (mouse_world) {
        update_aim(state, mouse_world.x, mouse_world.y);
      }
      update_game_state(state, pressed_keys, delta_seconds);
      render_game(context, state, sprites);
      frame_id = requestAnimationFrame(tick);
    }

    window.addEventListener("keydown", handle_key_down);
    window.addEventListener("keyup", handle_key_up);
    window.addEventListener("blur", handle_blur);
    canvas_element.addEventListener("pointermove", handle_pointer_move);
    canvas_element.addEventListener("pointerdown", handle_pointer_down);

    load_game_sprites(HERO, DUMMY).then((loaded_sprites) => {
      if (is_cancelled) return;
      sprites = loaded_sprites;
      previous_time = performance.now();
      render_game(context, state, sprites);
      frame_id = requestAnimationFrame(tick);
    });

    return () => {
      is_cancelled = true;
      cancelAnimationFrame(frame_id);
      window.removeEventListener("keydown", handle_key_down);
      window.removeEventListener("keyup", handle_key_up);
      window.removeEventListener("blur", handle_blur);
      canvas_element.removeEventListener("pointermove", handle_pointer_move);
      canvas_element.removeEventListener("pointerdown", handle_pointer_down);
    };
  });
</script>

<main class="stage">
  <canvas
    bind:this={canvas_element}
    class="game-canvas"
    width={CANVAS_WIDTH}
    height={CANVAS_HEIGHT}
    style="width: {CANVAS_WIDTH}px; height: {CANVAS_HEIGHT}px;"
    aria-label="Game canvas"
  ></canvas>
</main>

<style>
  :global(body) {
    margin: 0;
    background: #101218;
    color: #e8ecf2;
    font-family: system-ui, sans-serif;
  }

  .stage {
    min-height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
    box-sizing: border-box;
  }

  .game-canvas {
    display: block;
    border-radius: 6px;
    box-shadow: 0 20px 50px rgb(0 0 0 / 50%);
    image-rendering: pixelated;
    cursor: crosshair;
  }
</style>
