# no-name-game

## Stack & Commands

- **Toolchain:** Svelte 5 + **Vite+** (`vite-plus` / `vp` CLI) + plain JavaScript. No TypeScript, no SvelteKit, no Tailwind, no game engine, no extra runtime dependencies.
- **Commands:** `npm run dev` (`vp dev`, port `5173`), `npm run check:fix` (`vp check --fix`), `npm run verify` (`vp check && vp test run && aislop ci`), `npm run build` (`vp build`).
- **NgenSprite daemon:** After any task that starts the NgenSprite server (`ngensprite serve`), stop it before reporting done. Never leave it running in the background.

## Architecture Invariants

- **Character-first plain JS:** Each character is one plain JS object in `src/characters/<name>.js` (`id`, `name`, `hp`, `palette`, `sprites`, `abilities`, plus `speed`/`radius` or `hit_flash`/`respawn_delay`) registered in `src/characters/index.js`. No `.svelte` per character, no ECS, no OOP classes.
- **Definitions vs. instances:** Character definitions are immutable recipes. `src/game.js` creates plain JS live instances carrying `def` (`player.def`, `dummy.def`) — **never** Svelte reactive state (`state.svelte.js`) for the 60fps loop.
- **Separation of concerns:** `src/world.js` (room, tiles, `PROJECTION_Y`, bounds), `src/abilities.js` (shared mechanics reading per-character stats from `def.abilities`), `src/game.js` (plain JS state + update rules), `src/render.js` (pure Canvas 2D drawing), `src/sprites.js` (`SPRITE_SCALE`, `bake_sprite`, `make_solid_palette`), `src/App.svelte` (canvas, keyboard, startup bake, RAF loop only).

## Visuals & Perspective

- **45° asymmetric three-quarter view (straight rotation):** `PROJECTION_Y = Math.SQRT1_2`, `800×520` canvas, `10×8` tiles (`1 tile = 64px = 16 sprite px` at `4×` integer scale), `imageSmoothingEnabled = false`, `image-rendering: pixelated`, `0/0` ruler at bottom-left.
- **Art:** Character-grid pixel sprites in code (array of strings + palette object, `.` transparent), baked once at startup. No image files, no in-app sprite editor.
