<script>
  import { SvelteSet } from "svelte/reactivity";
  import { CANVAS_HEIGHT, CANVAS_WIDTH, create_game_state, render_game, update_game_state } from "./game.js";

  let canvas_element = null;

  $effect(() => {
    if (!canvas_element) return;

    const context = canvas_element.getContext("2d");
    const device_pixel_ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas_element.width = CANVAS_WIDTH * device_pixel_ratio;
    canvas_element.height = CANVAS_HEIGHT * device_pixel_ratio;
    context.setTransform(device_pixel_ratio, 0, 0, device_pixel_ratio, 0, 0);

    const state = create_game_state();
    const pressed_keys = new SvelteSet();
    let frame_id = 0;
    let previous_time = performance.now();

    function handle_key_down(event) {
      if (event.code === "KeyW" || event.code === "KeyA" || event.code === "KeyS" || event.code === "KeyD") {
        pressed_keys.add(event.code);
      }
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

      update_game_state(state, pressed_keys, delta_seconds);
      render_game(context, state);
      frame_id = requestAnimationFrame(tick);
    }

    window.addEventListener("keydown", handle_key_down);
    window.addEventListener("keyup", handle_key_up);
    window.addEventListener("blur", handle_blur);

    render_game(context, state);
    frame_id = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame_id);
      window.removeEventListener("keydown", handle_key_down);
      window.removeEventListener("keyup", handle_key_up);
      window.removeEventListener("blur", handle_blur);
    };
  });
</script>

<main class="stage">
  <canvas bind:this={canvas_element} class="game-canvas" style="width: {CANVAS_WIDTH}px; height: {CANVAS_HEIGHT}px;" aria-label="Game canvas"></canvas>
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
    display: grid;
    place-items: center;
  }

  .game-canvas {
    display: block;
    border-radius: 6px;
    box-shadow: 0 20px 50px rgb(0 0 0 / 50%);
  }
</style>
