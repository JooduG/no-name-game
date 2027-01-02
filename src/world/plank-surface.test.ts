import { describe, expect, it } from "vite-plus/test";
import { rasterize_plank_tile } from "./plank-surface.ts";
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

describe("shared procedural wood plank surface", () => {
  it("rasterizes deterministically for vertical bridge and horizontal interior floorboards with zero pure white", () => {
    const bridge_a = rasterize_plank_tile({ palette: "dark_oak", orientation: "vertical", tone: "bridge", width: TILE_SIZE, height: TILE_H });
    const bridge_b = rasterize_plank_tile({ palette: "dark_oak", orientation: "vertical", tone: "bridge", width: TILE_SIZE, height: TILE_H });
    expect(bridge_a).toEqual(bridge_b);

    const floor_a = rasterize_plank_tile({
      palette: "dark_oak",
      orientation: "horizontal",
      tone: "interior_light",
      width: TILE_SIZE,
      height: TILE_H,
    });
    const floor_b = rasterize_plank_tile({
      palette: "dark_oak",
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

  it("uses a lighter tone distribution for interior_light than bridge from the same dark_oak palette", () => {
    const bridge = rasterize_plank_tile({ palette: "dark_oak", orientation: "vertical", tone: "bridge", width: TILE_SIZE, height: TILE_H });
    const interior = rasterize_plank_tile({
      palette: "dark_oak",
      orientation: "horizontal",
      tone: "interior_light",
      width: TILE_SIZE,
      height: TILE_H,
    });
    expect(avg_luminance(interior)).toBeGreaterThan(avg_luminance(bridge));
  });
});
