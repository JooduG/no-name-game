import { describe, expect, it } from "vite-plus/test";
import { rasterize_house_pixels } from "./house-maker.ts";
import {
  get_house_dimensions,
  get_house_door_pos,
  get_house_row_slices,
  is_behind_house_roof,
  is_house_tile_solid,
  ROOF_PALETTES,
  TRIM_PALETTES,
  WALL_PALETTES,
  type HouseDefinition,
} from "./houses.ts";
import { HOME_MAP, move_with_collision } from "./maps.ts";
import { PROJECTION_Y, TILE_SIZE } from "./world.ts";

const TILE_H = Math.round(TILE_SIZE * PROJECTION_Y);

const TEST_COTTAGE: HouseDefinition = {
  id: "test_cottage",
  col: 12,
  row: 5,
  width_tiles: 3,
  depth_tiles: 2,
  wall_height_tiles: 1.5,
  roof_height_tiles: 2.0,
  wall_palette: "cream_plaster",
  roof_palette: "golden_thatch",
  trim_palette: "dark_oak",
  door: { col_offset: 1, radius: 30 },
  attachments: [],
};

const SECOND_HOUSE: HouseDefinition = {
  id: "second_cottage",
  col: 2,
  row: 3,
  width_tiles: 2,
  depth_tiles: 1,
  wall_height_tiles: 1.25,
  roof_height_tiles: 1.5,
  wall_palette: "cream_plaster",
  roof_palette: "golden_thatch",
  trim_palette: "dark_oak",
};

describe("data-driven houses and procedural house maker", () => {
  it("defines palettes with valid hex colors and zero pure white", () => {
    const hex_re = /^#[0-9a-f]{6}$/i;
    const all_colors = [
      ...Object.values(WALL_PALETTES).flatMap((p) => [...p.palette, p.weave_color]),
      ...Object.values(ROOF_PALETTES).flatMap((p) => [...p.palette]),
      ...Object.values(TRIM_PALETTES).flatMap((p) => [...p.beam, ...p.plinth]),
    ];
    for (const color of all_colors) {
      expect(color).toMatch(hex_re);
      expect(color.toLowerCase()).not.toBe("#ffffff");
    }
  });

  it("rasterizes deterministically with non-empty roof/wall pixels and zero pure white", () => {
    const dims = get_house_dimensions(TEST_COTTAGE, TILE_H);
    const first = rasterize_house_pixels(TEST_COTTAGE, TILE_H);
    const second = rasterize_house_pixels(TEST_COTTAGE, TILE_H);
    expect(first.width).toBe(dims.canvas_w);
    expect(first.height).toBe(dims.canvas_h);
    expect(first.data).toEqual(second.data);

    let roof_opaque = 0;
    let wall_opaque = 0;
    let white_pixels = 0;
    for (let y = 0; y < first.height; y += 1) {
      for (let x = 0; x < first.width; x += 1) {
        const off = (y * first.width + x) * 4;
        const a = first.data[off + 3];
        if (a === 0) continue;
        if (y < dims.roof_h) roof_opaque += 1;
        else wall_opaque += 1;
        if (first.data[off] === 255 && first.data[off + 1] === 255 && first.data[off + 2] === 255) {
          white_pixels += 1;
        }
      }
    }
    expect(roof_opaque).toBeGreaterThan(0);
    expect(wall_opaque).toBeGreaterThan(0);
    expect(white_pixels).toBe(0);
  });

  it("computes per-tile solidity, door pos, row slice ordering, and walk-behind roof overlap", () => {
    expect(is_house_tile_solid([TEST_COTTAGE], 12, 5)).toBe(true);
    expect(is_house_tile_solid([TEST_COTTAGE], 14, 6)).toBe(true);
    expect(is_house_tile_solid([TEST_COTTAGE], 11, 5)).toBe(false);
    expect(is_house_tile_solid([TEST_COTTAGE], 15, 6)).toBe(false);
    expect(is_house_tile_solid([TEST_COTTAGE], 13, 4)).toBe(false);
    expect(is_house_tile_solid([TEST_COTTAGE], 13, 7)).toBe(false);

    expect(get_house_door_pos(TEST_COTTAGE)).toEqual({
      x: 13.5 * TILE_SIZE,
      y: 7 * TILE_SIZE + 8,
    });
    expect(get_house_door_pos(SECOND_HOUSE)).toBeNull();

    const slices = get_house_row_slices(TEST_COTTAGE, TILE_H);
    expect(slices).toHaveLength(2);
    expect(slices[0].kind).toBe("roof");
    expect(slices[1].kind).toBe("wall");
    expect(slices[0].sort_y).toBeLessThan(slices[1].sort_y);

    // Behind roof on row 4 -> fades; in front on row 7 or far to side -> does not fade
    expect(is_behind_house_roof(TEST_COTTAGE, { x: 13.5 * TILE_SIZE, y: 4.5 * TILE_SIZE }, TILE_H)).toBe(true);
    expect(is_behind_house_roof(TEST_COTTAGE, { x: 13.5 * TILE_SIZE, y: 7.5 * TILE_SIZE }, TILE_H)).toBe(false);
    expect(is_behind_house_roof(TEST_COTTAGE, { x: 4 * TILE_SIZE, y: 4.5 * TILE_SIZE }, TILE_H)).toBe(false);
  });

  it("rasterizes unique patterns for identically sized houses at different positions/ids", () => {
    const twin: HouseDefinition = { ...TEST_COTTAGE, id: "twin_cottage", col: 16 };
    const first = rasterize_house_pixels(TEST_COTTAGE, TILE_H);
    const second = rasterize_house_pixels(twin, TILE_H);
    expect(first.width).toBe(second.width);
    expect(first.height).toBe(second.height);
    expect(first.data).not.toEqual(second.data);
  });

  it("supports a second house purely as data", () => {
    const second_pixels = rasterize_house_pixels(SECOND_HOUSE, TILE_H);
    expect(second_pixels.width).toBe(2 * TILE_SIZE + 20);
    expect(is_house_tile_solid([TEST_COTTAGE, SECOND_HOUSE], 2, 3)).toBe(true);
    expect(is_house_tile_solid([TEST_COTTAGE, SECOND_HOUSE], 3, 3)).toBe(true);
    expect(is_house_tile_solid([TEST_COTTAGE, SECOND_HOUSE], 2, 4)).toBe(false);
  });

  it("blocks every solid house tile on HOME_MAP while keeping rows 4 and 7 walkable and portal aligned", () => {
    const radius = { x: 14, y: 12 };
    const watermill = HOME_MAP.houses[0];
    expect(watermill).toBeDefined();

    // Cannot walk north into the front wall tiles (row 6, cols 12..14)
    for (let c = 12; c <= 14; c += 1) {
      const entity = { x: (c + 0.5) * TILE_SIZE, y: 7.4 * TILE_SIZE };
      move_with_collision(HOME_MAP, entity, 0, -TILE_SIZE, radius);
      expect(entity.y).toBeGreaterThanOrEqual(7 * TILE_SIZE + radius.y);
    }

    // Can walk freely behind the house on row 4 (cols 12..14)
    const behind = { x: 12.5 * TILE_SIZE, y: 4.5 * TILE_SIZE };
    move_with_collision(HOME_MAP, behind, TILE_SIZE, 0, radius);
    expect(behind.x).toBeCloseTo(13.5 * TILE_SIZE, 4);

    // Doorway portal aligns with derived door position and is reachable from row 7
    const door_pos = get_house_door_pos(watermill);
    expect(door_pos).not.toBeNull();
    expect(HOME_MAP.portals[0].x).toBe(door_pos?.x);
    expect(HOME_MAP.portals[0].y).toBe(door_pos?.y);
  });

  it("supports gable_front and slope_back roof shapes with water_wheel_mount reserved on west", () => {
    const watermill = HOME_MAP.houses[0];
    expect(watermill.roof_shape).toBe("gable_front");
    expect(watermill.attachments).toContainEqual({ kind: "water_wheel_mount", side: "west" });

    const gable = rasterize_house_pixels(watermill, TILE_H);
    const slope_back = rasterize_house_pixels({ ...watermill, roof_shape: "slope_back" }, TILE_H);
    expect(gable.data).not.toEqual(slope_back.data);

    // Calm low-contrast thatch: darkest shadow tone (#7d551e) is a minority accent
    const dims = get_house_dimensions(watermill, TILE_H);
    for (const buf of [gable, slope_back]) {
      let roof_opaque = 0;
      let dark_shadow = 0;
      for (let y = 0; y < dims.roof_h; y += 1) {
        for (let x = 0; x < dims.canvas_w; x += 1) {
          const off = (y * dims.canvas_w + x) * 4;
          if (buf.data[off + 3] === 0) continue;
          roof_opaque += 1;
          if (buf.data[off] === 0x7d && buf.data[off + 1] === 0x55 && buf.data[off + 2] === 0x1e) {
            dark_shadow += 1;
          }
        }
      }
      expect(dark_shadow / roof_opaque).toBeLessThan(0.25);
    }
  });
});
