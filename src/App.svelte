<script>
  import { SvelteSet } from "svelte/reactivity";
  import { CANVAS_HEIGHT, CANVAS_WIDTH, create_game_state, render_game, start_swing, update_game_state } from "./game.js";
  import {
    DUMMY_BROKEN_SPRITE,
    DUMMY_PALETTE,
    DUMMY_SPRITE,
    FLOOR_TILE,
    HERO_PALETTE,
    HERO_SPRITE,
    HERO_SWING_0,
    HERO_SWING_1,
    HERO_SWING_2,
    ROOM_PALETTE,
    SHADOW_PALETTE,
    SHADOW_SPRITE,
    SLASH_SPRITE,
    WALL_TILE,
    bake_sprite,
    make_solid_palette,
  } from "./sprites.js";
  import SpriteEditor from "./SpriteEditor.svelte";

  const WHITE_DUMMY_PALETTE = make_solid_palette(DUMMY_PALETTE, "#ffffff");

  let canvas_element = null;
  let active_frame_id = $state("hero");
  let hero_grid = $state([...HERO_SPRITE]);
  let swing_0_grid = $state([...HERO_SWING_0]);
  let swing_1_grid = $state([...HERO_SWING_1]);
  let swing_2_grid = $state([...HERO_SWING_2]);
  let dummy_grid = $state([...DUMMY_SPRITE]);
  let sprites = null;

  const editor_frames = $derived([
    { id: "hero", label: "Hero", export_name: "HERO_SPRITE", grid: hero_grid, palette: HERO_PALETTE },
    { id: "swing_0", label: "Swing 1", export_name: "HERO_SWING_0", grid: swing_0_grid, palette: HERO_PALETTE },
    { id: "swing_1", label: "Swing 2", export_name: "HERO_SWING_1", grid: swing_1_grid, palette: HERO_PALETTE },
    { id: "swing_2", label: "Swing 3", export_name: "HERO_SWING_2", grid: swing_2_grid, palette: HERO_PALETTE },
    { id: "dummy", label: "Dummy", export_name: "DUMMY_SPRITE", grid: dummy_grid, palette: DUMMY_PALETTE },
  ]);

  function get_grid(id) {
    if (id === "hero") return hero_grid;
    if (id === "swing_0") return swing_0_grid;
    if (id === "swing_1") return swing_1_grid;
    if (id === "swing_2") return swing_2_grid;
    return dummy_grid;
  }

  function paint_pixel(id, row, col, char) {
    const grid = get_grid(id);
    const line = grid[row];
    if (line[col] === char) return;
    grid[row] = line.slice(0, col) + char + line.slice(col + 1);
  }

  function reset_frame(id) {
    if (id === "hero") hero_grid = [...HERO_SPRITE];
    else if (id === "swing_0") swing_0_grid = [...HERO_SWING_0];
    else if (id === "swing_1") swing_1_grid = [...HERO_SWING_1];
    else if (id === "swing_2") swing_2_grid = [...HERO_SWING_2];
    else if (id === "dummy") dummy_grid = [...DUMMY_SPRITE];
  }

  $effect(() => {
    const baked = bake_sprite(hero_grid, HERO_PALETTE);
    if (sprites) sprites.hero = baked;
  });

  $effect(() => {
    const baked_0 = bake_sprite(swing_0_grid, HERO_PALETTE);
    const baked_1 = bake_sprite(swing_1_grid, HERO_PALETTE);
    const baked_2 = bake_sprite(swing_2_grid, HERO_PALETTE);
    if (sprites) sprites.hero_swing = [baked_0, baked_1, baked_2];
  });

  $effect(() => {
    const baked_dummy = bake_sprite(dummy_grid, DUMMY_PALETTE);
    const baked_flash = bake_sprite(dummy_grid, WHITE_DUMMY_PALETTE);
    if (sprites) {
      sprites.dummy = baked_dummy;
      sprites.dummy_flash = baked_flash;
    }
  });

  $effect(() => {
    if (!canvas_element) return;

    const context = canvas_element.getContext("2d");
    context.imageSmoothingEnabled = false;

    sprites = {
      hero: bake_sprite(hero_grid, HERO_PALETTE),
      hero_swing: [bake_sprite(swing_0_grid, HERO_PALETTE), bake_sprite(swing_1_grid, HERO_PALETTE), bake_sprite(swing_2_grid, HERO_PALETTE)],
      slash: bake_sprite(SLASH_SPRITE, HERO_PALETTE),
      dummy: bake_sprite(dummy_grid, DUMMY_PALETTE),
      dummy_flash: bake_sprite(dummy_grid, WHITE_DUMMY_PALETTE),
      dummy_broken: bake_sprite(DUMMY_BROKEN_SPRITE, DUMMY_PALETTE),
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
      } else if (event.code === "Space" && !event.repeat && document.activeElement?.tagName !== "BUTTON") {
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
  <SpriteEditor
    frames={editor_frames}
    active_id={active_frame_id}
    on_select={(id) => {
      active_frame_id = id;
    }}
    on_paint={paint_pixel}
    on_reset={reset_frame}
  />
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
