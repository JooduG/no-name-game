import { describe, expect, it } from "vite-plus/test";
import { rasterize_interior_pixels } from "./interior-maker.ts";
import { get_interior_dimensions, get_interior_exit_portal, type InteriorDefinition } from "./interiors.ts";
import { get_map, move_with_collision } from "./maps.ts";
import { PROJECTION_Y, TILE_SIZE } from "./world.ts";

const TILE_H = Math.round(TILE_SIZE * PROJECTION_Y);

const TEST_INTERIOR: InteriorDefinition = {
  id: "test_mill",
  name: "Test Mill",
  cols: 10,
  rows: 8,
  wall_height_tiles: 1.5,
  wall_palette: "cream_plaster",
  trim_palette: "dark_oak",
  floor_palette: "dark_oak",
  floor_tone: "interior_light",
  door_cols: [4, 5],
  spawn: { x: 5 * TILE_SIZE, y: 6 * TILE_SIZE },
  exit_target: { map_id: "home", x: 13.5 * TILE_SIZE, y: 7.75 * TILE_SIZE },
  furniture: [],
};

const SECOND_INTERIOR: InteriorDefinition = {
  id: "side_interior",
  name: "Side Cottage Interior",
  cols: 8,
  rows: 6,
  wall_height_tiles: 1.5,
  wall_palette: "cream_plaster",
  trim_palette: "dark_oak",
  floor_palette: "dark_oak",
  floor_tone: "interior_light",
  door_cols: [3, 4],
  spawn: { x: 4 * TILE_SIZE, y: 4 * TILE_SIZE },
  exit_target: { map_id: "home", x: 17.5 * TILE_SIZE, y: 7.75 * TILE_SIZE },
  furniture: [],
};

describe("data-driven interiors and procedural interior maker", () => {
  it("rasterizes deterministically with walls, floor, open doorway, and zero pure white", () => {
    const first = rasterize_interior_pixels(TEST_INTERIOR, TILE_H);
    const second = rasterize_interior_pixels(TEST_INTERIOR, TILE_H);
    expect(first.data).toEqual(second.data);

    let wall_opaque = 0;
    let floor_opaque = 0;
    let white_pixels = 0;
    const { dims } = first;
    for (let y = 0; y < first.height; y += 1) {
      for (let x = 0; x < first.width; x += 1) {
        const off = (y * first.width + x) * 4;
        if (first.data[off + 3] === 0) continue;
        if (y < dims.wall_h && x >= dims.floor_x0 && x < dims.floor_x1) wall_opaque += 1;
        if (y >= dims.floor_y0 && y < dims.floor_y1 && x >= dims.floor_x0 && x < dims.floor_x1) floor_opaque += 1;
        if (first.data[off] === 255 && first.data[off + 1] === 255 && first.data[off + 2] === 255) white_pixels += 1;
      }
    }
    expect(wall_opaque).toBeGreaterThan(0);
    expect(floor_opaque).toBeGreaterThan(0);
    expect(white_pixels).toBe(0);

    // Exit portal centers on door_cols [4, 5]
    expect(get_interior_exit_portal(TEST_INTERIOR)).toEqual({
      x: 5 * TILE_SIZE,
      y: 7.3 * TILE_SIZE,
      radius: 28,
      target_map: "home",
      target_x: 13.5 * TILE_SIZE,
      target_y: 7.75 * TILE_SIZE,
    });
  });

  it("supports a second house interior purely from data", () => {
    const dims = get_interior_dimensions(SECOND_INTERIOR, TILE_H);
    const rendered = rasterize_interior_pixels(SECOND_INTERIOR, TILE_H);
    expect(rendered.width).toBe(8 * TILE_SIZE);
    expect(rendered.height).toBe(dims.height);
    expect(get_interior_exit_portal(SECOND_INTERIOR).x).toBe(4 * TILE_SIZE);
  });

  it("wires mill_interior with interior metadata, solid perimeter walls, open doorway, and exit portal", () => {
    const map = get_map("mill_interior");
    expect(map.interior).not.toBeNull();
    expect(map.portals[0].target_map).toBe("home");

    const radius = { x: 14, y: 12 };
    // Cannot walk north into row 0 wall
    const north = { x: 5 * TILE_SIZE, y: 1.4 * TILE_SIZE };
    move_with_collision(map, north, 0, -TILE_SIZE, radius);
    expect(north.y).toBeGreaterThanOrEqual(TILE_SIZE + radius.y);

    // Can walk south into open doorway cols 4..5 on row 7
    const door = { x: 5 * TILE_SIZE, y: 6.8 * TILE_SIZE };
    move_with_collision(map, door, 0, TILE_SIZE * 0.5, radius);
    expect(door.y).toBeGreaterThan(7 * TILE_SIZE);
  });
});
