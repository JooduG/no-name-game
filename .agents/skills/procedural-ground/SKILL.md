---
name: procedural-ground
description: "Extends and tunes the data-driven 16-bit procedural ground renderer in src/world/tile_maker.js (dual-grid biome buffer, low-contrast base weave, ordered 2x2 seam dither, 3/4 recessed path lips, and jittered pixel-art motifs). Use when adding biomes (sand, snow, stone), tuning palettes or weaves, or fixing ground shimmer and seam artifacts. Do NOT use for PNG sprite conversion (use sprite-convert) or combat telegraphs in src/render.js."
---

# Procedural Ground (16-Bit Retro Pipeline)

Maintain and extend the deterministic, data-driven ground renderer in `src/world/tile_maker.js`.

## 1. Architecture Contract (`src/world/tile_maker.js`)

1. **Pass 1 — Stepped Dual-Grid Biome Buffer (`build_biome_buffer`)**:
   - Domain-warp coordinates snapped to `WARP_SNAP_PX = 4` steps for intentional 16-bit pixel staircases.
   - Smoothstep bilinear interpolation across the 4 surrounding tile centers, recording `biome_buf`, `second_buf`, and `margin_buf`.
   - Single 1px isolated-pixel cleanup pass to remove orphan boundary dots.
2. **Pass 2 — Low-Contrast Base Weave & Elevation Seams (`render_base_weave_and_seams`)**:
   - Fill each biome using a staggered horizontal `WEAVES` pattern (~5–7% lightness shift from `palette[1]`) so the ground stays calm when scrolling.
   - **Soft seams** (e.g. `meadow ↔ forest`, `margin < 0.14`): apply an ordered `2×2` checkerboard dither between winner and runner-up biomes.
   - **Recessed `crisp` paths** (e.g. `dirt`): top lip gets `2px`-stepped overhanging grass teeth (`1px` down) with a `1–2px` dark recessed dirt shadow underneath; bottom lip has **no** dark outline and steps grass `1px` upward in `2px` chunks; center track (`margin > 0.72`) gets lighter compacted-soil weave accents.
3. **Pass 2.5 — Interlocking Seam Patches (`stamp_seam_patches`)**:
   - Stamp flat-bottomed pixel masks (`SEAM_PATCHES`) on a `12×8` jittered grid where `margin < 0.28` between non-`crisp` biomes.
4. **Pass 3 — Noise-Driven Jittered Motifs (`stamp_noise_driven_clusters`)**:
   - `10×7` foreshortened jittered grid with negative-space density gating (`macro > 0.22 ? 0.6 : 0.06`).
   - Deterministic `flip_x` horizontal flipping per stamp.
   - Stamp roles: `0` = skip, `1` = biome shadow, `2` = biome mid, `3` = biome highlight, `4–5` = muted gray pebbles (`#646b73` / `#8b9299`), `6–7` = dark twig / ochre pine needle (`#6b5034` / `#8c6d46`).
5. **Caching & Performance**:
   - Pre-render once per `map.id` into an offscreen `<canvas>` via `get_ground_canvas(map)` and blit with `imageSmoothingEnabled = false`.

## 2. Known Anti-Patterns (Never Reintroduce)

- **White-noise pixel/block rolls (`1×1`, `2×2`, `4×4`, `6×6`)** → causes TV-static scroll shimmer and checkerboard mosaics.
- **Quantized smooth fBM color bands** → reads as military camo blobs rather than 16-bit pixel art.
- **Smooth 1px curves or random `1×1` spray-paint border dithering** → clashes with blocky pixel-art sprites; keep `WARP_SNAP_PX = 4` + ordered `2×2` dither + flat-bottomed seam patches.
- **Pure `#ffffff` pebbles/flowers, `context.ellipse()` bushes, or uniform dark outlines around paths** → reads as floating sparkles / pasted stickers.

## 3. Recipe: Adding a New Biome (Data Only)

1. Add a `WEAVES` entry in `src/world/tile_maker.js` if a new weave rhythm is needed (e.g., `sand_ripples`, `snow_drift`).
2. Add a `BIOMES` entry with `id`, `priority`, 4-color hue-shifted `palette` (shadow → base → mid → highlight), `weave_type`, `weave_color`, `motifs`, `motif_density`, and `border_style` (`"crisp"`, `"overhang"`, or `"soft"`).
3. Map its `TILE.*` code in `sample_tile_biome(map, col, row)`.
4. Run `npm run workflow` to verify formatting, lint, tests, `aislop ci`, and production build.
