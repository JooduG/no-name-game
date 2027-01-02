import { describe, expect, it } from "vite-plus/test";
import { rasterize_plank_tile } from "./plank-surface.ts";
import { recolor_tree_trunk_pixels, WOOD_PALETTES } from "./wood-palette.ts";
import { PROJECTION_Y, TILE_SIZE } from "./world.ts";

const TILE_H = Math.round(TILE_SIZE * PROJECTION_Y);

function avg_luminance(data: Uint8ClampedArray): number {
  let sum = 0;
  const count = data.length / 4;
  for (let i = 0; i < data.length; i += 4) {
    sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  }
  return sum / count;
}

describe("shared procedural wood plank surface and wood palettes", () => {
  it("defines wood palettes with valid hex colors and zero pure white", () => {
    const hex_re = /^#[0-9a-f]{6}$/i;
    for (const ramp of Object.values(WOOD_PALETTES)) {
      for (const color of ramp) {
        expect(color).toMatch(hex_re);
        expect(color.toLowerCase()).not.toBe("#ffffff");
      }
    }
  });

  it("rasterizes deterministically for vertical bridge and horizontal interior floorboards with zero pure white", () => {
    const bridge_a = rasterize_plank_tile({ palette: "oak", orientation: "vertical", tone: "bridge", width: TILE_SIZE, height: TILE_H });
    const bridge_b = rasterize_plank_tile({ palette: "oak", orientation: "vertical", tone: "bridge", width: TILE_SIZE, height: TILE_H });
    expect(bridge_a).toEqual(bridge_b);

    const floor_a = rasterize_plank_tile({
      palette: "oak",
      orientation: "horizontal",
      tone: "interior_light",
      width: TILE_SIZE,
      height: TILE_H,
    });
    const floor_b = rasterize_plank_tile({
      palette: "oak",
      orientation: "horizontal",
      tone: "interior_light",
      width: TILE_SIZE,
      height: TILE_H,
    });
    expect(floor_a).toEqual(floor_b);

    for (const buf of [bridge_a, floor_a]) {
      let pure_white = 0;
      for (let i = 0; i < buf.length; i += 4) {
        if (buf[i] === 255 && buf[i + 1] === 255 && buf[i + 2] === 255) pure_white += 1;
      }
      expect(pure_white).toBe(0);
    }
  });

  it("uses a lighter tone distribution for interior_light than bridge from the same oak palette", () => {
    const bridge = rasterize_plank_tile({ palette: "oak", orientation: "vertical", tone: "bridge", width: TILE_SIZE, height: TILE_H });
    const interior = rasterize_plank_tile({
      palette: "oak",
      orientation: "horizontal",
      tone: "interior_light",
      width: TILE_SIZE,
      height: TILE_H,
    });
    expect(avg_luminance(interior)).toBeGreaterThan(avg_luminance(bridge));
  });

  it("changes plank output when switching village wood palette to birch", () => {
    const oak = rasterize_plank_tile({ palette: "oak", orientation: "vertical", tone: "bridge", width: TILE_SIZE, height: TILE_H });
    const birch = rasterize_plank_tile({ palette: "birch", orientation: "vertical", tone: "bridge", width: TILE_SIZE, height: TILE_H });
    expect(birch).not.toEqual(oak);
    expect(avg_luminance(birch)).toBeGreaterThan(avg_luminance(oak));
  });

  it("remaps brown tree trunk pixels to target wood palette while leaving green foliage untouched", () => {
    // 2 pixels: warm brown oak trunk (#401c06) and green foliage (#085d17)
    const input = new Uint8ClampedArray([0x40, 0x1c, 0x06, 255, 0x08, 0x5d, 0x17, 255]);
    const birch_out = recolor_tree_trunk_pixels(input, "birch");
    // Trunk pixel should now be birch tone[1] (#6e5c4c)
    expect([birch_out[0], birch_out[1], birch_out[2], birch_out[3]]).toEqual([0x6e, 0x5c, 0x4c, 255]);
    // Foliage pixel must be untouched
    expect([birch_out[4], birch_out[5], birch_out[6], birch_out[7]]).toEqual([0x08, 0x5d, 0x17, 255]);
  });
});
