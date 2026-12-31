# no-name-game

## Stack & Commands

- **Toolchain:** Svelte 5 + **Vite+** (`vite-plus` / `vp` CLI) + plain JavaScript. No TypeScript, no SvelteKit, no Tailwind, no game engine, no extra runtime dependencies.
- **Commands:** `npm run dev` (`vp dev`, port `5173`), `npm run check:fix` (`vp check --fix`), `npm run verify` (`vp check && vp test run && aislop ci`), `npm run build` (`vp build`).
- **NgenSprite daemon:** After any task that starts the NgenSprite server (`ngensprite serve`), stop it before reporting done. Never leave it running in the background.
- **Shell note:** If `vp` is not on the global `PATH`, invoke via `npx vp` (or `npm run ...`).

## Architecture Invariants

- **Character-first plain JS:** Each character is one plain JS object co-located with its PNGs in `src/characters/<name>/<name>.js` (`id`, `name`, `hp`, `scale`, `anchor`, `sprites`, `abilities`, plus `speed`/`radius` or `hit_flash`/`respawn_delay`) registered in `src/characters/index.js`. No `.svelte` per character, no ECS, no OOP classes.
- **Ability slots & combat boundary:** Use shared slot IDs (`basic_attack`, `charge_attack`) with all tuning data on each character's `abilities` entries and character-specific functions in `src/characters/<name>/<name>.js`. `src/combat.js` holds only shared rules (`get_ability`, `apply_hit`, `is_in_arc`) and imports nothing from `src/characters/`.
- **Definitions vs. instances:** Character definitions are immutable recipes. `src/game.js` creates plain JS live instances carrying `def` (`player.def`, `dummy.def`) — **never** Svelte reactive state (`state.svelte.js`) for the 60fps loop.
- **Separation of concerns:** `src/world/world.js` (room, tiles, `PROJECTION_Y`, bounds, co-located with `floor.png`/`wall.png`), `src/combat.js` (shared hit/arc/ability lookup rules), `src/characters/cowen/cowen.js` (hero tuning + ability functions), `src/game.js` (plain JS state + update rules), `src/render.js` (pure Canvas 2D drawing + image loading), `src/App.svelte` (canvas, keyboard, startup load, RAF loop only).
- **Store decisions, derive everything else:** Character and ability definitions store only raw tuning decisions—never derived values. Store phase lengths (`windup`, `active`, `recovery`, `cooldown`) instead of timeline timestamps (`duration`, `active_start`, `active_end`), `arc_degrees` instead of radians, and derive frame intervals from `recovery / sprites.spin.length`. Put shared derivation helpers (`get_ability_duration`, `get_active_window`, `half_arc_radians`) in `src/combat.js`.
- **Unified ability & sprite conventions:** Group ability fields by unit (`id`/`kind`/`damage`/`cooldown` → `radius` or `projectile: { speed, range }` / `arc_degrees` → phase objects `windup`, `active`, `recovery`). Tag every ability with a `kind` discriminator (`"slash"`, `"spin"`, `"shot"`, `"volley"`) so `src/game.js` and `src/render.js` dispatch by `ability.kind` instead of character IDs. Each phase object stores `{ duration, move_speed_scale?, ... }` (default `move_speed_scale` is `1`; never hardcode phase movement locks in `src/game.js`). Store `windup.max_hold` as extra grace time _after_ `windup.duration`, prefix visual-only effects with `telegraph_` (e.g. `active.telegraph_expand_scale`), use `radius` (not `reach`) for melee attack distance, keep multi-frame sprite animations as arrays (`swing: [...]`, `spin: [...]`) with named poses (`idle`, `idle_back`, `draw`, `release`) as separate keys, and name character-specific ability helpers after `ability.kind` (e.g., `check_slash_hit`, `get_spin_frame`, `get_volley_shot_count`) rather than slot IDs.
- **One commit per idea:** Keep refactors, renames, and tuning tweaks in separate focused commits rather than bundling unrelated changes.

## Visuals & Perspective

- **45° asymmetric three-quarter view (straight rotation):** `PROJECTION_Y = Math.SQRT1_2`, full-window (`100vw × 100vh`) responsive canvas, `CAMERA_ZOOM = 2` (integer 2×) clamped to room bounds, `10×8` tiles (`1 tile = 64px`), `imageSmoothingEnabled = false`, `image-rendering: pixelated`, no debug rulers.
- **Combat telegraphs:** Draw slash arcs and charge rings in code on the ground plane (`scaleY = PROJECTION_Y`) under the character sprite, resetting `globalAlpha` afterwards.
- **Art:** `64×64` 16-color RGBA PNG sprites co-located in `src/characters/<name>/` and `src/world/`, imported statically in character/world definitions, with per-character `scale` and `anchor` (no hardcoded `* 4` or pixel offsets in `src/render.js`). No in-app sprite editor.
