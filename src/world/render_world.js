import { TILE } from "./maps.js";
import { PROJECTION_Y, TILE_SIZE } from "./world.js";

function is_water_tile(map, c, r) {
  if (r < 0 || r >= map.rows || c < 0 || c >= map.cols) return false;
  const t = map.grid[r][c];
  return t === TILE.WATER || t === TILE.SHALLOW_WATER || t === TILE.BRIDGE || t === TILE.STEPPING_STONE;
}

function is_path_tile(map, c, r) {
  if (r < 0 || r >= map.rows || c < 0 || c >= map.cols) return false;
  const t = map.grid[r][c];
  return t === TILE.PATH || t === TILE.BRIDGE;
}

function draw_animated_water_tile(context, cell, world_time, is_shallow) {
  const { c: col, r: row, tx: tile_x, ty: tile_y, tile_h } = cell;
  context.fillStyle = is_shallow ? "#2a7eb8" : "#1f6aa0";
  context.fillRect(tile_x, tile_y, TILE_SIZE, tile_h);

  context.fillStyle = is_shallow ? "rgba(92, 182, 224, 0.22)" : "rgba(16, 72, 118, 0.24)";
  const band = (row * 13 + col * 17) % 20;
  context.fillRect(tile_x, tile_y + band, TILE_SIZE, 10);

  const speed = is_shallow ? 15 : 28;
  const phase = (world_time * speed + col * 19 + row * 11) % tile_h;
  context.fillStyle = is_shallow ? "rgba(215, 242, 255, 0.36)" : "rgba(200, 234, 255, 0.42)";
  context.fillRect(tile_x + 12 + ((col * 17) % 14), tile_y + phase, 14, 2);
  const phase2 = (phase + tile_h * 0.5) % tile_h;
  context.fillRect(tile_x + 34 - ((row * 7) % 12), tile_y + phase2, 12, 2);
}

function draw_shoreline_edges(context, map, cell) {
  const { c, r, tx, ty, tile_h } = cell;
  if (!is_water_tile(map, c - 1, r)) {
    context.fillStyle = "#5c4a2e";
    context.fillRect(tx, ty, 5, tile_h);
    context.fillStyle = "rgba(215, 240, 255, 0.45)";
    context.fillRect(tx + 5, ty, 2, tile_h);
  }
  if (!is_water_tile(map, c + 1, r)) {
    context.fillStyle = "#5c4a2e";
    context.fillRect(tx + TILE_SIZE - 5, ty, 5, tile_h);
    context.fillStyle = "rgba(215, 240, 255, 0.45)";
    context.fillRect(tx + TILE_SIZE - 7, ty, 2, tile_h);
  }
  if (!is_water_tile(map, c, r - 1)) {
    context.fillStyle = "#5c4a2e";
    context.fillRect(tx, ty, TILE_SIZE, 5);
    context.fillStyle = "rgba(215, 240, 255, 0.45)";
    context.fillRect(tx, ty + 5, TILE_SIZE, 2);
  }
  if (!is_water_tile(map, c, r + 1)) {
    context.fillStyle = "#5c4a2e";
    context.fillRect(tx, ty + tile_h - 5, TILE_SIZE, 5);
  }
}

function draw_autotiled_path_tile(context, map, cell) {
  const { c, r, tx, ty, tile_h } = cell;
  const n = is_path_tile(map, c, r - 1);
  const s = is_path_tile(map, c, r + 1);
  const w = is_path_tile(map, c - 1, r);
  const e = is_path_tile(map, c + 1, r);
  const pad_x = 8;
  const pad_y = 6;
  const left = w ? tx : tx + pad_x;
  const right = e ? tx + TILE_SIZE : tx + TILE_SIZE - pad_x;
  const top = n ? ty : ty + pad_y;
  const bottom = s ? ty + tile_h : ty + tile_h - pad_y;

  context.fillStyle = "#7a5330";
  context.fillRect(left - 2, top - 2, right - left + 4, bottom - top + 4);
  context.fillStyle = "#b07f4a";
  context.fillRect(left, top, right - left, bottom - top);
  context.fillStyle = "#8f6438";
  context.fillRect(tx + 18 + ((c * 13 + r * 7) % 16), ty + 14 + ((r * 11) % 10), 3, 2);
  context.fillStyle = "#c99a62";
  context.fillRect(tx + 34 - ((c * 9) % 12), ty + 24 - ((r * 5) % 8), 4, 2);
}

function draw_grounded_stepping_stone(context, cell, world_time) {
  const { c: col, r: row, tx, ty, tile_h } = cell;
  const cx = tx + TILE_SIZE / 2;
  const cy = ty + tile_h / 2;
  const pulse = (Math.sin(world_time * 3 + col * 1.4 + row * 0.9) * 0.5 + 0.5) * 3;

  context.save();
  context.strokeStyle = "rgba(220, 245, 255, 0.42)";
  context.lineWidth = 1.5;
  context.beginPath();
  context.ellipse(cx, cy + 2, 22 + pulse, 13 + pulse * 0.6, 0, 0, Math.PI * 2);
  context.stroke();
  context.restore();

  context.fillStyle = "#2b3842";
  context.beginPath();
  context.ellipse(cx, cy + 4, 19, 11, 0, 0, Math.PI * 2);
  context.fill();

  context.fillStyle = "#7c8085";
  context.beginPath();
  context.ellipse(cx, cy, 18, 10, 0, 0, Math.PI * 2);
  context.fill();

  context.fillStyle = "#a3a7ad";
  context.beginPath();
  context.ellipse(cx - 4, cy - 3, 9, 4, -0.2, 0, Math.PI * 2);
  context.fill();
}

function draw_wooden_bridge_tile(context, map, cell) {
  const { c, r, tx: tile_x, ty: tile_y, tile_h } = cell;
  const is_west_end = !is_water_tile(map, c - 1, r);
  const is_east_end = !is_water_tile(map, c + 1, r);

  context.fillStyle = "rgba(10, 22, 34, 0.42)";
  context.fillRect(tile_x, tile_y + tile_h - 1, TILE_SIZE, 6);

  context.fillStyle = "#5c3b20";
  context.fillRect(tile_x, tile_y - 2, TILE_SIZE, tile_h + 4);
  for (let px = 0; px < TILE_SIZE; px += 8) {
    context.fillStyle = px % 16 === 0 ? "#8e5d34" : "#7a4e2a";
    context.fillRect(tile_x + px, tile_y + 2, 7, tile_h - 4);
    context.fillStyle = "#422915";
    context.fillRect(tile_x + px + 7, tile_y + 2, 1, tile_h - 4);
  }
  context.fillStyle = "#694121";
  context.fillRect(tile_x, tile_y - 5, TILE_SIZE, 5);
  context.fillRect(tile_x, tile_y + tile_h, TILE_SIZE, 5);
  context.fillStyle = "#a67342";
  context.fillRect(tile_x, tile_y - 5, TILE_SIZE, 2);
  context.fillRect(tile_x, tile_y + tile_h, TILE_SIZE, 2);

  context.fillStyle = "#4a2e17";
  if (is_west_end) {
    context.fillRect(tile_x, tile_y - 10, 7, 11);
    context.fillRect(tile_x, tile_y + tile_h - 2, 7, 11);
  }
  if (is_east_end) {
    context.fillRect(tile_x + TILE_SIZE - 7, tile_y - 10, 7, 11);
    context.fillRect(tile_x + TILE_SIZE - 7, tile_y + tile_h - 2, 7, 11);
  }
}

function draw_interior_stone_wall_tile(context, tx, ty, tile_h) {
  context.fillStyle = "#4a4e57";
  context.fillRect(tx, ty, TILE_SIZE, tile_h);
  context.fillStyle = "#6b707a";
  context.fillRect(tx, ty, TILE_SIZE, 10);
  context.fillStyle = "#2f333a";
  context.fillRect(tx, ty + 10, TILE_SIZE, 2);
  context.fillRect(tx, ty + 26, TILE_SIZE, 2);
  context.fillRect(tx, ty + tile_h - 3, TILE_SIZE, 3);
  context.fillRect(tx + 20, ty + 10, 2, 16);
  context.fillRect(tx + 48, ty + 10, 2, 16);
  context.fillRect(tx + 8, ty + 26, 2, tile_h - 29);
  context.fillRect(tx + 36, ty + 26, 2, tile_h - 29);
}

function draw_tile_cell(context, map, cell, world_sprites, world_time) {
  const { c, r, tx, ty, tile_h } = cell;
  const t = map.grid[r][c];
  if (t === TILE.GRASS) {
    context.fillStyle = "#4f9b3d";
    context.fillRect(tx, ty, TILE_SIZE, tile_h);
    if ((r * 13 + c * 7) % 3 === 0) {
      context.fillStyle = "#66b54c";
      context.fillRect(tx + 14 + ((c * 11) % 24), ty + 10 + ((r * 9) % 18), 3, 5);
      context.fillRect(tx + 18 + ((c * 11) % 24), ty + 12 + ((r * 9) % 18), 2, 4);
    }
  } else if (t === TILE.FOREST) {
    context.fillStyle = "#2d6b38";
    context.fillRect(tx, ty, TILE_SIZE, tile_h);
    context.fillStyle = "#3a7f42";
    context.fillRect(tx + 10 + ((c * 17) % 28), ty + 8 + ((r * 13) % 20), 6, 4);
  } else if (t === TILE.PATH) {
    context.fillStyle = "#4f9b3d";
    context.fillRect(tx, ty, TILE_SIZE, tile_h);
    draw_autotiled_path_tile(context, map, cell);
  } else if (t === TILE.WATER) {
    draw_animated_water_tile(context, cell, world_time, false);
    draw_shoreline_edges(context, map, cell);
  } else if (t === TILE.SHALLOW_WATER) {
    draw_animated_water_tile(context, cell, world_time, true);
    draw_shoreline_edges(context, map, cell);
  } else if (t === TILE.BRIDGE) {
    draw_animated_water_tile(context, cell, world_time, false);
    draw_wooden_bridge_tile(context, map, cell);
  } else if (t === TILE.STEPPING_STONE) {
    draw_animated_water_tile(context, cell, world_time, true);
    draw_shoreline_edges(context, map, cell);
    draw_grounded_stepping_stone(context, cell, world_time);
  } else if (t === TILE.WOOD_FLOOR) {
    context.drawImage(world_sprites.wood_floor, tx, ty, TILE_SIZE, tile_h);
  } else if (t === TILE.WALL) {
    draw_interior_stone_wall_tile(context, tx, ty, tile_h);
  }
}

function draw_home_ambient(context, map, tile_h, player) {
  for (let r = 2; r < map.rows - 1; r += 1) {
    for (let c = 1; c < map.cols - 2; c += 1) {
      const t = map.grid[r][c];
      if (t !== TILE.GRASS && t !== TILE.FOREST) continue;
      const hash = (r * 73 + c * 37) % 17;
      if (hash === 0 || hash === 5) {
        const fx = c * TILE_SIZE + 14 + ((hash * 7) % 30);
        const fy = r * tile_h + 10 + ((hash * 11) % 24);
        context.fillStyle = hash === 0 ? "#f2e088" : "#e892a8";
        context.fillRect(fx, fy, 4, 4);
        context.fillStyle = "#ffffff";
        context.fillRect(fx + 1, fy + 1, 2, 2);
      } else if (hash === 9 || hash === 12) {
        const bx = c * TILE_SIZE + 22;
        const by = r * tile_h + 18;
        context.fillStyle = "#1d4f28";
        context.beginPath();
        context.ellipse(bx, by + 3, 10, 5, 0, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = "#2d7a36";
        context.beginPath();
        context.ellipse(bx, by, 9, 6, 0, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = "#48a346";
        context.fillRect(bx - 4, by - 3, 4, 3);
      }
    }
  }

  if (map.dummy_pos) {
    const dx = Math.round(map.dummy_pos.x);
    const dy = Math.round(map.dummy_pos.y * PROJECTION_Y);
    context.fillStyle = "rgba(122, 83, 48, 0.55)";
    context.beginPath();
    context.ellipse(dx, dy + 2, 42, 24, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#5c3b20";
    context.fillRect(dx - 38, dy - 18, 5, 16);
    context.fillRect(dx + 34, dy - 18, 5, 16);
    context.fillRect(dx - 38, dy - 14, 14, 3);
    context.fillRect(dx + 25, dy - 14, 14, 3);
  }

  if (map.house?.door && player) {
    const door_x = Math.round(map.house.door.x);
    const door_y = Math.round(map.house.door.y * PROJECTION_Y);
    const dist = Math.hypot(player.x - map.house.door.x, player.y - map.house.door.y);
    context.fillStyle = "rgba(255, 224, 140, 0.25)";
    context.beginPath();
    context.ellipse(door_x, door_y, 24, 10, 0, 0, Math.PI * 2);
    context.fill();
    if (dist < 72) {
      context.fillStyle = "#ffe599";
      context.font = "bold 11px ui-monospace, monospace";
      context.textAlign = "center";
      context.fillText("↑ Enter", door_x, door_y - 46);
      context.textAlign = "left";
    }
  }
}

function draw_interior_details(context, tile_h) {
  const hx = 5 * TILE_SIZE;
  const hy = tile_h - 14;
  context.fillStyle = "#2b2420";
  context.fillRect(hx - 22, hy - 12, 44, 22);
  context.fillStyle = "#ff9d3b";
  context.fillRect(hx - 10, hy - 4, 20, 10);
  context.fillStyle = "#ffe57f";
  context.fillRect(hx - 6, hy - 2, 12, 6);

  context.fillStyle = "#d9c8a9";
  context.fillRect(1.1 * TILE_SIZE, 4.1 * tile_h, 16, 18);
  context.fillRect(1.4 * TILE_SIZE, 4.25 * tile_h, 14, 16);
  context.fillStyle = "#9e8c6e";
  context.fillRect(1.1 * TILE_SIZE + 4, 4.1 * tile_h + 4, 8, 2);

  const rug_x = 3.5 * TILE_SIZE;
  const rug_y = 3.2 * tile_h;
  const rug_w = 3 * TILE_SIZE;
  const rug_h = 2.0 * tile_h;
  context.fillStyle = "#7a322d";
  context.fillRect(rug_x, rug_y, rug_w, rug_h);
  context.strokeStyle = "#c9a459";
  context.lineWidth = 3;
  context.strokeRect(rug_x + 4, rug_y + 4, rug_w - 8, rug_h - 8);

  context.fillStyle = "rgba(255, 224, 150, 0.3)";
  context.fillRect(4 * TILE_SIZE, 6.8 * tile_h, 2 * TILE_SIZE, tile_h * 1.2);
  context.fillStyle = "#ffe599";
  context.font = "bold 11px ui-monospace, monospace";
  context.textAlign = "center";
  context.fillText("↓ Exit", 5 * TILE_SIZE, 7.35 * tile_h);
  context.textAlign = "left";
}

export function draw_tile_map(context, map, world_sprites, world_time, player) {
  const tile_h = Math.round(TILE_SIZE * PROJECTION_Y);
  context.imageSmoothingEnabled = false;

  for (let r = 0; r < map.rows; r += 1) {
    const ty = r * tile_h;
    for (let c = 0; c < map.cols; c += 1) {
      draw_tile_cell(context, map, { c, r, tx: c * TILE_SIZE, ty, tile_h }, world_sprites, world_time);
    }
  }

  if (map.id === "home") {
    draw_home_ambient(context, map, tile_h, player);
  } else if (map.id === "mill_interior") {
    draw_interior_details(context, tile_h);
  }
}

export function draw_house_and_wheel(context, house, world_sprites, world_time) {
  const foot_x = Math.round(house.x);
  const foot_y = Math.round(house.y * PROJECTION_Y);
  const w = house.width;
  const h = house.height;
  context.fillStyle = "rgba(10, 12, 16, 0.32)";
  context.beginPath();
  context.ellipse(foot_x, foot_y + 4, w * 0.46, 18, 0, 0, Math.PI * 2);
  context.fill();

  context.imageSmoothingEnabled = false;
  context.drawImage(world_sprites.watermill_house, foot_x - Math.round(w / 2), foot_y - h + 16, w, h);

  // Subtle animated splash foam directly underneath the baked-in waterwheel
  const wheel_foam_x = foot_x - 66;
  const wheel_foam_y = foot_y - 16;
  const splash = (Math.sin(world_time * 9) * 0.5 + 0.5) * 6;
  context.fillStyle = "rgba(220, 245, 255, 0.65)";
  context.fillRect(wheel_foam_x - 16 - splash * 0.4, wheel_foam_y, 32 + splash * 0.8, 4);
  context.fillStyle = "rgba(255, 255, 255, 0.45)";
  context.fillRect(wheel_foam_x - 10, wheel_foam_y + 4, 20, 2);

  // Chimney smoke wisps aligned directly over the chimney mouth
  const chimney_x = foot_x + 56;
  const chimney_y = foot_y - h + 20;
  for (let i = 0; i < 3; i += 1) {
    const t = (world_time * 0.45 + i * 0.33) % 1;
    const sx = chimney_x + Math.sin(world_time * 2 + i * 2) * 5 + t * 12;
    const sy = chimney_y - t * 30;
    const sr = 3 + t * 7;
    context.fillStyle = `rgba(225, 230, 238, ${(1 - t) * 0.45})`;
    context.beginPath();
    context.arc(sx, sy, sr, 0, Math.PI * 2);
    context.fill();
  }
}

export function draw_tree(context, tree, world_sprites) {
  const foot_x = Math.round(tree.x);
  const foot_y = Math.round(tree.y * PROJECTION_Y);
  const sprite = tree.kind === "pine" ? world_sprites.tree_pine : world_sprites.tree_oak;
  const size = tree.kind === "pine" ? 96 : 92;

  context.fillStyle = "rgba(10, 12, 16, 0.35)";
  context.beginPath();
  context.ellipse(foot_x, foot_y + 2, 24, 9, 0, 0, Math.PI * 2);
  context.fill();

  context.imageSmoothingEnabled = false;
  context.drawImage(sprite, foot_x - Math.round(size / 2), foot_y - size + 12, size, size);
}

export function draw_furniture_item(context, item, world_sprites) {
  const foot_x = Math.round(item.x);
  const foot_y = Math.round(item.y * PROJECTION_Y);
  const sprite = world_sprites[item.kind];
  if (!sprite) return;
  const size = item.kind === "millstone" ? 72 : 76;

  context.fillStyle = "rgba(10, 12, 16, 0.32)";
  context.beginPath();
  context.ellipse(foot_x, foot_y + 4, 24, 10, 0, 0, Math.PI * 2);
  context.fill();

  context.imageSmoothingEnabled = false;
  context.drawImage(sprite, foot_x - Math.round(size / 2), foot_y - size + 18, size, size);
}
