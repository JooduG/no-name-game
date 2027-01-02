import { describe, expect, it } from "vite-plus/test";
import { create_game_state } from "../game_state.js";
import { CAMERA_ZOOM, PROJECTION_Y, ROOM_SCREEN_HEIGHT, ROOM_WORLD_WIDTH, WALL_HEIGHT, client_to_world, compute_camera } from "./world.js";

describe("camera and coordinate conversion", () => {
  it("converts screen coordinates to world coordinates with camera zoom and projection inversion", () => {
    const camera = { x: 200, y: 100, zoom: CAMERA_ZOOM, viewport_width: 800, viewport_height: 600 };
    const unscaled_rect = { left: 0, top: 0, width: 800, height: 600 };
    const center = client_to_world(400, 300, unscaled_rect, camera);
    expect(center.x).toBeCloseTo(200, 6);
    expect(center.y).toBeCloseTo(100 / PROJECTION_Y, 6);

    const offset = client_to_world(400 + 80 * CAMERA_ZOOM, 300 + 50 * PROJECTION_Y * CAMERA_ZOOM, unscaled_rect, camera);
    expect(offset.x).toBeCloseTo(280, 6);
    expect(offset.y).toBeCloseTo(100 / PROJECTION_Y + 50, 6);

    const scaled_rect = { left: 10, top: 20, width: 400, height: 300 };
    const scaled = client_to_world(10 + 200, 20 + 150, scaled_rect, camera);
    expect(scaled.x).toBeCloseTo(200, 6);
    expect(scaled.y).toBeCloseTo(100 / PROJECTION_Y, 6);
  });

  it("centers camera when viewport exceeds room and clamps to room edges when smaller", () => {
    const state = create_game_state();
    const wide = compute_camera(state.player, 1920, 1080, CAMERA_ZOOM);
    expect(wide.x).toBeCloseTo(ROOM_WORLD_WIDTH / 2, 6);
    expect(wide.y).toBeCloseTo((-WALL_HEIGHT + ROOM_SCREEN_HEIGHT) / 2, 6);

    state.player.x = 0;
    state.player.y = 0;
    const clamped = compute_camera(state.player, 640, 480, CAMERA_ZOOM);
    expect(clamped.x).toBeCloseTo(160, 6);
    expect(clamped.y).toBeCloseTo(-WALL_HEIGHT + 120, 6);
  });
});
