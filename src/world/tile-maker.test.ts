import { describe, expect, it } from "vite-plus/test";
import { build_biome_buffer, is_water_tile, value_noise_2d } from "./biome-field.ts";
import { BIOMES, BIOME_LIST } from "./biomes.ts";
import { get_water_flow, HOME_MAP, STILL_FLOW, TILE } from "./maps.ts";
import { extract_water_overlay_data } from "./water-overlay.ts";
import { PROJECTION_Y } from "./world.ts";

describe("procedural ground tile maker", () => {
  it("defines dirt, meadow, and forest biomes with 4-color palettes and valid motif_density", () => {
    for (const key of ["dirt", "meadow", "forest"] as const) {
      const biome = BIOMES[key];
      expect(biome.palette).toHaveLength(4);
      expect(biome.motif_density).toBeGreaterThan(0);
      expect(biome.motif_density).toBeLessThanOrEqual(1);
    }
  });

  it("computes deterministic smooth value noise within [-1, 1]", () => {
    for (let y = 0; y < 20; y += 1) {
      for (let x = 0; x < 20; x += 1) {
        const a = value_noise_2d(x * 0.17, y * 0.19, 7);
        const b = value_noise_2d(x * 0.17, y * 0.19, 7);
        expect(a).toBe(b);
        expect(a).toBeGreaterThanOrEqual(-1);
        expect(a).toBeLessThanOrEqual(1);
      }
    }
  });

  it("produces an identical biome buffer across runs on HOME_MAP", () => {
    const tile_h = Math.round(64 * PROJECTION_Y);
    const first = build_biome_buffer(HOME_MAP, tile_h);
    const second = build_biome_buffer(HOME_MAP, tile_h);
    expect(first.biome_buf.length).toBe(HOME_MAP.cols * 64 * HOME_MAP.rows * tile_h);
    expect(first.biome_buf).toEqual(second.biome_buf);
  });

  it("defines water_deep and water_shallow surfaces without weaves or motifs", () => {
    for (const key of ["water_deep", "water_shallow"] as const) {
      const surface = BIOMES[key];
      expect(surface.is_water).toBe(true);
      expect(surface.palette).toHaveLength(4);
      expect(surface.weave_type).toBeNull();
      expect(surface.motifs).toEqual([]);
      expect(surface.border_style).toBe("soft");
    }
  });

  it("matches water_mask to biome_buf, locks bridge rows, and jogs non-bridge banks", () => {
    expect(HOME_MAP.grid[15][10]).toBe(TILE.GRASS);
    expect(HOME_MAP.grid[15][11]).toBe(TILE.GRASS);

    const tile_h = Math.round(64 * PROJECTION_Y);
    const width = HOME_MAP.cols * 64;
    const { biome_buf, water_mask } = build_biome_buffer(HOME_MAP, tile_h);

    let mask_mismatches = 0;
    let bridge_mismatches = 0;
    let jogged_diff_count = 0;
    const bridge_start_y = 8 * tile_h - 8;
    const bridge_end_y = 9 * tile_h + 8;

    for (let y = 0; y < HOME_MAP.rows * tile_h; y += 1) {
      const r = Math.floor(y / tile_h);
      const is_bridge_band = y >= bridge_start_y && y < bridge_end_y;
      for (let x = 0; x < width; x += 1) {
        const idx = y * width + x;
        const is_water_biome = Boolean(BIOME_LIST[biome_buf[idx]].is_water);
        const mask_val = water_mask[idx] === 1;
        if (is_water_biome !== mask_val) mask_mismatches += 1;

        const c = Math.floor(x / 64);
        const raw_water = is_water_tile(HOME_MAP, c, r);
        if (is_bridge_band && mask_val !== raw_water) bridge_mismatches += 1;
        if (!is_bridge_band && mask_val !== raw_water) jogged_diff_count += 1;
      }
    }

    expect(mask_mismatches).toBe(0);
    expect(bridge_mismatches).toBe(0);
    expect(jogged_diff_count).toBeGreaterThan(0);
  });

  it("clamps out-of-bounds water lookups so rivers do not cap at map edges", () => {
    expect(is_water_tile(HOME_MAP, 11, -1)).toBe(true);
    expect(is_water_tile(HOME_MAP, 11, HOME_MAP.rows)).toBe(false);

    const tile_h = Math.round(64 * PROJECTION_Y);
    const { water_mask } = build_biome_buffer(HOME_MAP, tile_h);
    // Row 0, col 11 is deep river — top edge pixel stays water
    expect(water_mask[11 * 64 + 32]).toBe(1);
  });

  it("excludes water from land blending so forest banks have no phantom meadow strip", () => {
    const tile_h = Math.round(64 * PROJECTION_Y);
    const width = HOME_MAP.cols * 64;
    const { biome_buf, water_mask } = build_biome_buffer(HOME_MAP, tile_h);

    let meadow_in_forest_bank = 0;
    for (const [r, c] of [
      [0, 10],
      [0, 13],
    ]) {
      for (let ly = 0; ly < tile_h; ly += 1) {
        const row_off = (r * tile_h + ly) * width;
        for (let lx = 0; lx < 64; lx += 1) {
          const idx = row_off + c * 64 + lx;
          if (water_mask[idx] === 1) continue;
          if (biome_buf[idx] === BIOMES.meadow.id) meadow_in_forest_bank += 1;
        }
      }
    }
    expect(meadow_in_forest_bank).toBe(0);
  });

  it("enforces 16px map-border and tile-corner dead-zones with zero bank jog", () => {
    const tile_h = Math.round(64 * PROJECTION_Y);
    const width = HOME_MAP.cols * 64;
    const height = HOME_MAP.rows * tile_h;
    const { water_mask } = build_biome_buffer(HOME_MAP, tile_h);

    let border_mismatches = 0;
    for (let y = 0; y < height; y += 1) {
      const r = Math.floor(y / tile_h);
      const is_border_y = y < 16 || y >= height - 16;
      for (let x = 0; x < width; x += 1) {
        if (!is_border_y && x >= 16 && x < width - 16) continue;
        const c = Math.floor(x / 64);
        const expected = is_water_tile(HOME_MAP, c, r) ? 1 : 0;
        if (water_mask[y * width + x] !== expected) border_mismatches += 1;
      }
    }
    expect(border_mismatches).toBe(0);

    // Tile vertex (10, 2) is a real water/land corner where the river steps west
    let corner_mismatches = 0;
    const corner_x = 10 * 64;
    const corner_y = 2 * tile_h;
    for (let y = corner_y - 15; y < corner_y + 16; y += 1) {
      const r = Math.floor(y / tile_h);
      for (let x = corner_x - 15; x < corner_x + 16; x += 1) {
        const c = Math.floor(x / 64);
        const expected = is_water_tile(HOME_MAP, c, r) ? 1 : 0;
        if (water_mask[y * width + x] !== expected) corner_mismatches += 1;
      }
    }
    expect(corner_mismatches).toBe(0);
  });

  it("produces a stepped dither transition between water_deep and water_shallow", () => {
    const tile_h = Math.round(64 * PROJECTION_Y);
    const { biome_buf, second_buf, margin_buf } = build_biome_buffer(HOME_MAP, tile_h);
    const deep_id = BIOMES.water_deep.id;
    const shallow_id = BIOMES.water_shallow.id;

    let deep_count = 0;
    let shallow_count = 0;
    let seam_count = 0;
    for (let i = 0; i < biome_buf.length; i += 1) {
      const a = biome_buf[i];
      const b = second_buf[i];
      if (a === deep_id) deep_count += 1;
      if (a === shallow_id) shallow_count += 1;
      if (((a === deep_id && b === shallow_id) || (a === shallow_id && b === deep_id)) && margin_buf[i] < 0.14) {
        seam_count += 1;
      }
    }

    expect(deep_count).toBeGreaterThan(0);
    expect(shallow_count).toBeGreaterThan(0);
    expect(seam_count).toBeGreaterThan(0);
  });

  it("marks liquid surfaces with isLiquid and decouples default-still flow", () => {
    expect(BIOMES.water_deep.isLiquid).toBe(true);
    expect(BIOMES.water_shallow.isLiquid).toBe(true);
    expect(BIOMES.dirt.isLiquid).toBe(false);
    expect(BIOMES.meadow.isLiquid).toBe(false);
    expect(BIOMES.forest.isLiquid).toBe(false);

    expect(get_water_flow({}, 0, 0)).toEqual(STILL_FLOW);
    expect(get_water_flow(HOME_MAP, 10, 5)).toEqual({ flowX: 0, flowY: 1, sway: 0 });
    expect(get_water_flow(HOME_MAP, 10, 13)).toEqual({ flowX: 0, flowY: 0.35, sway: 1 });
  });

  it("extracts sparse liquid overlay anchors, shorelines, and bridge flecks inside water_mask", () => {
    const tile_h = Math.round(64 * PROJECTION_Y);
    const width = HOME_MAP.cols * 64;
    const height = HOME_MAP.rows * tile_h;
    const buffers = build_biome_buffer(HOME_MAP, tile_h);
    const surface = { ...buffers, width, height, tile_h };
    const overlay = extract_water_overlay_data(HOME_MAP, surface);

    expect(overlay.anchors.length).toBeGreaterThan(0);
    expect(overlay.north_bands.length).toBeGreaterThan(0);
    expect(overlay.impact_shore.length).toBeGreaterThan(0);
    expect(overlay.bridge_flecks.length).toBeGreaterThan(0);
    expect("side_shore" in overlay).toBe(false);

    for (const anchor of overlay.anchors) {
      expect(surface.water_mask[anchor.y * width + anchor.x]).toBe(1);
    }
  });
});
