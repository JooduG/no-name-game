# no-name-game

## Stack & Commands

- **Toolchain:** Svelte 5 + **Vite+** (`vite-plus` / `vp` CLI) + plain JavaScript. No TypeScript, no SvelteKit, no Tailwind, no game engine, no extra runtime dependencies.
- **Commands:** `npm run dev` (`vp dev`, port `5173`), `npm run check:fix` (`vp check --fix`), `npm run verify` (`vp check && vp test run && aislop ci`), `npm run build` (`vp build`).
- **NgenSprite daemon:** After any task that starts the NgenSprite server (`ngensprite serve`), stop it before reporting done. Never leave it running in the background.

## Architecture Invariants

- **Character-first plain JS:** Each character is one plain JS object co-located with its PNGs in `src/characters/<name>/<name>.js` (`id`, `name`, `hp`, `scale`, `anchor`, `sprites`, `abilities`, plus `speed`/`radius` or `hit_flash`/`respawn_delay`) registered in `src/characters/index.js`. No `.svelte` per character, no ECS, no OOP classes.
- **Ability slots & combat boundary:** Use shared slot IDs (`basic_attack`, `charge_attack`) with all tuning data on each character's `abilities` entries and character-specific functions in `src/characters/<name>/<name>.js`. `src/combat.js` holds only shared rules (`get_ability`, `apply_hit`, `is_in_arc`) and imports nothing from `src/characters/`.
- **Definitions vs. instances:** Character definitions are immutable recipes. `src/game.js` creates plain JS live instances carrying `def` (`player.def`, `dummy.def`) — **never** Svelte reactive state (`state.svelte.js`) for the 60fps loop.
- **Separation of concerns:** `src/world/world.js` (room, tiles, `PROJECTION_Y`, bounds, co-located with `floor.png`/`wall.png`), `src/combat.js` (shared hit/arc/ability lookup rules), `src/characters/cowen/cowen.js` (hero tuning + ability functions), `src/game.js` (plain JS state + update rules), `src/render.js` (pure Canvas 2D drawing + image loading), `src/App.svelte` (canvas, keyboard, startup load, RAF loop only).

## Visuals & Perspective

- **45° asymmetric three-quarter view (straight rotation):** `PROJECTION_Y = Math.SQRT1_2`, full-window (`100vw × 100vh`) responsive canvas, `CAMERA_ZOOM = 2` (integer 2×) clamped to room bounds, `10×8` tiles (`1 tile = 64px`), `imageSmoothingEnabled = false`, `image-rendering: pixelated`, no debug rulers.
- **Combat telegraphs:** Draw slash arcs and charge rings in code on the ground plane (`scaleY = PROJECTION_Y`) under the character sprite, resetting `globalAlpha` afterwards.
- **Art:** `64×64` 16-color RGBA PNG sprites co-located in `src/characters/<name>/` and `src/world/`, imported statically in character/world definitions, with per-character `scale` and `anchor` (no hardcoded `* 4` or pixel offsets in `src/render.js`). No in-app sprite editor.
