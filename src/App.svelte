<script>
  import { SvelteSet } from "svelte/reactivity";
  import { DUMMY, HERO } from "./characters/index.js";
  import { create_game_state, start_swing, update_game_state } from "./game.js";
  import { bake_game_sprites, render_game } from "./render.js";
  import { CANVAS_HEIGHT, CANVAS_WIDTH } from "./world.js";

  let canvas_element = null;

  $effect(() => {
    if (!canvas_element) return;

    const context = canvas_element.getContext("2d");
    context.imageSmoothingEnabled = false;

    const sprites = bake_game_sprites(HERO, DUMMY);
    const state = create_game_state(HERO, DUMMY);
    const pressed_keys = new SvelteSet();
    let frame_id = 0;
    let previous_time = performance.now();

    function handle_key_down(event) {
      if (event.code === "KeyW" || event.code === "KeyA" || event.code === "KeyS" || event.code === "KeyD") {
        pressed_keys.add(event.code);
      } else if (event.code === "Space" && !event.repeat) {
        event.preventDefault();
        start_swing(state);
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
      render_game(context, state, sprites);
      frame_id = requestAnimationFrame(tick);
    }

    window.addEventListener("keydown", handle_key_down);
    window.addEventListener("keyup", handle_key_up);
    window.addEventListener("blur", handle_blur);

    render_game(context, state, sprites);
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
  }
</style>
