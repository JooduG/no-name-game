---
name: procedural-buildings
description: >-
  Extends and tunes data-driven procedural buildings, cutaway interiors, and the
  shared dark_oak wood plank surface in src/world/houses.ts, house-maker.ts,
  interiors.ts, interior-maker.ts, and plank-surface.ts. Use when adding houses
  or interiors, adjusting plaster/thatch/wood palettes, fixing walk-behind
  occlusion, or adding architectural detail passes. Do NOT use for ground
  biomes or river banks (use procedural-ground) or PNG sprites (use sprite-convert).
---

# Procedural Buildings & Interiors

Maintain the deterministic, data-driven building pipeline matching `procedural-ground`.

## 1. Architecture Contract

1. **Pure-data definitions:**
   - Exteriors live in `src/world/houses.ts` (`HouseDefinition`, `WALL_PALETTES`, `ROOF_PALETTES`, `TRIM_PALETTES`) and render into cached offscreen `<canvas>` surfaces via `src/world/house-maker.ts`.
   - Interiors live in `src/world/interiors.ts` (`InteriorDefinition`, `get_interior_dimensions`, `get_interior_exit_portal`) and render via `src/world/interior-maker.ts`.
   - Shared wood planks live in `src/world/plank-surface.ts` (`rasterize_plank_tile`, `get_plank_tile_canvas`): bridge uses `orientation: "vertical"`, `tone: "bridge"`; interior floors use `orientation: "horizontal"`, `tone: "interior_light"` (lifted `dark_oak` tones, clamped `<= 245`, never `#ffffff`).
2. **Per-instance seeding:** Always seed `fbm2` and `hash_pixel` from `(id, col, row)` (or `(id, cols, rows)`) so identically sized buildings generate unique plaster mottling, thatch bundles, and eave notches.
3. **Row-sliced depth sorting & walk-behind occlusion:**
   - Emit separate `roof` (`sort_y = row * TILE_SIZE`) and `wall` (`sort_y = (row + depth_tiles) * TILE_SIZE`) slices in `src/render.ts`.
   - When the player is behind the roof: draw the matching coursed stone foundation **strictly inside** the solid footprint, render the roof at `globalAlpha = 0.5`, and composite the `#161a24` roof-masked player silhouette (with grounded foot marker) at `globalAlpha = 0.6` using `tint_canvas_silhouette`.
4. **Integer pixel-grid craft:**
   - Seat diagonal timber braces flush against both top beam and corner posts using a clipped `dx + dy` band (never a vertically cut-off stepped line).
   - Match doorstep slabs to `TRIM_PALETTES[house.trim_palette].beam`.
   - Zero `ellipse()`/`arc()`, zero pure `#ffffff`.
5. **Base shell first:** Build and verify the structural shell (plaster walls, timber beams, thatched roof, doorway opening, cutaway interior) before layering optional detail passes (windows, chimneys, water wheels, rugs, hearths).

## 2. Known Anti-Patterns (Never Reintroduce)

- **Hardcoded local seeds** → produces identical copy-pasted buildings of the same size.
- **Exterior gravel aprons or faint 2px back-wall lines** → gravel clutters meadow grass; thin lines disappear into 8px thatch course seams.
- **Hardcoded bridge/floor hexes or pale glow doorsteps** → breaks the single local `dark_oak` wood family.
- **`"↓ Exit"` text labels inside cutaway rooms** → unnecessary clutter; the open doorway communicates the exit.

## 3. Recipe: Adding a New House & Interior (Data Only)

1. Add a `HouseDefinition` entry to `HOME_MAP.houses` in `src/world/maps.ts` (set `col`, `row`, `width_tiles`, `depth_tiles`, palettes, optional `door` and `attachments`).
2. To add an interior, define an `InteriorDefinition` (`cols`, `rows`, `wall_height_tiles`, `wall_palette`, `trim_palette`, `floor_palette`, `floor_tone: "interior_light"`, `door_cols`, `spawn`, `exit_target`, `furniture`), pass it to `build_interior_map(def)`, and register it in `MAPS`.
3. Add a portal on the exterior map pointing to `def.id` using `get_house_door_pos(house)`.
4. Run `pnpm workflow` to verify formatting, lint, types, tests, `aislop ci`, and production build.
