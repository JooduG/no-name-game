<script>
  import { SvelteSet } from "svelte/reactivity";
  import { CANVAS_HEIGHT, CANVAS_WIDTH, create_game_state, render_game, update_game_state } from "./game.js";
  import { FLOOR_TILE, HERO_PALETTE, HERO_SPRITE, ROOM_PALETTE, SHADOW_PALETTE, SHADOW_SPRITE, WALL_TILE, bake_sprite } from "./sprites.js";
  import SpriteEditor from "./SpriteEditor.svelte";

  let canvas_element = null;
  let hero_grid = $state([...HERO_SPRITE]);
  let sprites = null;

  function paint_pixel(row, col, char) {
    const line = hero_grid[row];
    if (line[col] === char) return;
    hero_grid[row] = line.slice(0, col) + char + line.slice(col + 1);
  }

  function reset_hero() {
    hero_grid = [...HERO_SPRITE];
  }

  $effect(() => {
    const baked = bake_sprite(hero_grid, HERO_PALETTE);
    if (sprites) {
      sprites.hero = baked;
    }
  });

  $effect(() => {
    if (!canvas_element) return;

    const context = canvas_element.getContext("2d");
    context.imageSmoothingEnabled = false;

    sprites = {
      hero: bake_sprite(hero_grid, HERO_PALETTE),
      floor: bake_sprite(FLOOR_TILE, ROOM_PALETTE),
      wall: bake_sprite(WALL_TILE, ROOM_PALETTE),
      shadow: bake_sprite(SHADOW_SPRITE, SHADOW_PALETTE),
    };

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
      sprites = null;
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
  <SpriteEditor grid={hero_grid} palette={HERO_PALETTE} on_paint={paint_pixel} on_reset={reset_hero} />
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
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 20px;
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
