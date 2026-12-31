import { get_charge_attack_release_frame } from "./characters/cowen/cowen.js";
import { get_ability, get_active_window, half_arc_radians } from "./combat.js";
import { FLOOR_TILE, PROJECTION_Y, ROOM_COLUMNS, ROOM_SCREEN_HEIGHT, ROOM_WORLD_WIDTH, TILE_SIZE, WALL_HEIGHT, WALL_TILE } from "./world/world.js";

function load_image(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Failed to load sprite: ${url}`));
    image.src = url;
  });
}

function make_white_silhouette(image) {
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext("2d");
  context.drawImage(image, 0, 0);
  context.globalCompositeOperation = "source-in";
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}

const SHADOW_RADIUS_X = 24;
const SHADOW_RADIUS_Y = 8;
const SHADOW_COLOR = "rgba(10, 12, 16, 0.42)";

const SLASH_INNER_RADIUS = 38;
const SLASH_MID_RADIUS = 58;
const SLASH_OUTER_RADIUS = 68;
const SLASH_DRIFT_DISTANCE = 4;
const SLASH_COLOR_STEEL = "#9fb0c2";
const SLASH_COLOR_WHITE = "#eef4fa";
const SLASH_ALPHA_START = 0.95;
const SLASH_ALPHA_ACTIVE_END = 0.45;
const SLASH_LINGER_DURATION = 0.1;

const CHARGE_RING_WHITE_WIDTH = 10;
const CHARGE_RING_STEEL_WIDTH = 16;
const CHARGE_RING_ALPHA = 0.55;
const CHARGE_FLASH_ALPHA = 1;

export async function load_game_sprites(hero, dummy) {
  const [hero_idle, hero_back, swing_0, swing_1, swing_2, swing_3, spin_0, spin_1, spin_2, spin_3, dummy_idle, floor, wall] = await Promise.all([
    load_image(hero.sprites.idle),
    load_image(hero.sprites.idle_back),
    load_image(hero.sprites.swing[0]),
    load_image(hero.sprites.swing[1]),
    load_image(hero.sprites.swing[2]),
    load_image(hero.sprites.swing[3]),
    load_image(hero.sprites.spin[0]),
    load_image(hero.sprites.spin[1]),
    load_image(hero.sprites.spin[2]),
    load_image(hero.sprites.spin[3]),
    load_image(dummy.sprites.idle),
    load_image(FLOOR_TILE),
    load_image(WALL_TILE),
  ]);
  return {
    hero: hero_idle,
    hero_back,
    hero_basic_attack: [swing_0, swing_1, swing_2, swing_3],
    hero_charge_attack: [spin_0, spin_1, spin_2, spin_3],
    dummy: dummy_idle,
    dummy_flash: make_white_silhouette(dummy_idle),
    floor,
    wall,
  };
}

function fill_annular_sector(context, inner_radius, outer_radius, start_angle, end_angle, color) {
  context.fillStyle = color;
  context.beginPath();
  context.arc(0, 0, outer_radius, start_angle, end_angle);
  context.arc(0, 0, inner_radius, end_angle, start_angle, true);
  context.closePath();
  context.fill();
}

function draw_slash_sector(context, foot_x, foot_y, swing, ability) {
  if (!ability || swing.phase !== "swinging") return;
  const { start: active_start, end: active_end } = get_active_window(ability);
  const linger_end = active_end + SLASH_LINGER_DURATION;
  if (swing.elapsed < active_start || swing.elapsed >= linger_end) return;

  let shift;
  let alpha;
  if (swing.elapsed < active_end) {
    const t = Math.min(Math.max((swing.elapsed - active_start) / (active_end - active_start), 0), 1);
    shift = -SLASH_DRIFT_DISTANCE * (1 - t);
    alpha = SLASH_ALPHA_START + (SLASH_ALPHA_ACTIVE_END - SLASH_ALPHA_START) * t;
  } else {
    const linger_t = Math.min(Math.max((swing.elapsed - active_end) / (linger_end - active_end), 0), 1);
    shift = 0;
    alpha = SLASH_ALPHA_ACTIVE_END * (1 - linger_t);
  }

  const half_arc = half_arc_radians(ability.arc_degrees);
  const start_angle = swing.aim_angle - half_arc;
  const end_angle = swing.aim_angle + half_arc;

  context.save();
  context.globalAlpha = alpha;
  context.translate(foot_x, foot_y);
  context.scale(1, PROJECTION_Y);
  fill_annular_sector(context, SLASH_INNER_RADIUS + shift, SLASH_MID_RADIUS + shift, start_angle, end_angle, SLASH_COLOR_STEEL);
  fill_annular_sector(context, SLASH_MID_RADIUS + shift, SLASH_OUTER_RADIUS + shift, start_angle, end_angle, SLASH_COLOR_WHITE);
  context.restore();
}

function draw_charge_ring(context, foot_x, foot_y, charge, ability) {
  if (!ability) return;
  if (charge.phase === "charging") {
    const radius = charge.radius;
    const mid = Math.max(0, radius - CHARGE_RING_WHITE_WIDTH);
    const inner = Math.max(0, mid - CHARGE_RING_STEEL_WIDTH);

    context.save();
    context.globalAlpha = CHARGE_RING_ALPHA;
    context.translate(foot_x, foot_y);
    context.scale(1, PROJECTION_Y);
    fill_annular_sector(context, inner, mid, 0, Math.PI * 2, SLASH_COLOR_STEEL);
    fill_annular_sector(context, mid, radius, 0, Math.PI * 2, SLASH_COLOR_WHITE);
    context.restore();
    return;
  }

  if (charge.phase === "active") {
    const t = Math.min(Math.max(charge.release_elapsed / ability.active.duration, 0), 1);
    const radius = charge.release_radius * (1 + (ability.active.telegraph_expand_scale - 1) * t);
    const inner = Math.max(0, radius - CHARGE_RING_WHITE_WIDTH - CHARGE_RING_STEEL_WIDTH);
    const alpha = CHARGE_FLASH_ALPHA * (1 - t);

    context.save();
    context.globalAlpha = alpha;
    context.translate(foot_x, foot_y);
    context.scale(1, PROJECTION_Y);
    fill_annular_sector(context, inner, radius, 0, Math.PI * 2, SLASH_COLOR_WHITE);
    context.restore();
  }
}

function draw_shadow(context, foot_x, foot_y) {
  context.fillStyle = SHADOW_COLOR;
  context.beginPath();
  context.ellipse(foot_x, foot_y, SHADOW_RADIUS_X, SHADOW_RADIUS_Y, 0, 0, Math.PI * 2);
  context.fill();
}

function draw_room(context, sprites) {
  const floor_height = Math.round(ROOM_SCREEN_HEIGHT);
  const floor_tile_height = Math.round(TILE_SIZE * PROJECTION_Y);
  const floor_rows = Math.ceil(floor_height / floor_tile_height);

  context.imageSmoothingEnabled = false;

  for (let column = 0; column < ROOM_COLUMNS; column += 1) {
    context.drawImage(sprites.wall, column * TILE_SIZE, -WALL_HEIGHT, TILE_SIZE, WALL_HEIGHT);
  }

  context.save();
  context.beginPath();
  context.rect(0, 0, ROOM_WORLD_WIDTH, floor_height);
  context.clip();
  for (let row = 0; row < floor_rows; row += 1) {
    const tile_y = row * floor_tile_height;
    for (let column = 0; column < ROOM_COLUMNS; column += 1) {
      context.drawImage(sprites.floor, column * TILE_SIZE, tile_y, TILE_SIZE, floor_tile_height);
    }
  }
  context.restore();

  context.strokeStyle = "#1e222c";
  context.lineWidth = 4;
  context.strokeRect(0, -WALL_HEIGHT, ROOM_WORLD_WIDTH, WALL_HEIGHT + floor_height);
}

function draw_dummy(context, dummy, sprites) {
  const foot_x = Math.round(dummy.x);
  const foot_y = Math.round(dummy.y * PROJECTION_Y);
  const shake = dummy.flash_timer > 0 ? Math.round(Math.sin(dummy.flash_timer * 90) * 4) : 0;

  draw_shadow(context, foot_x, foot_y);
  context.imageSmoothingEnabled = false;

  const sprite = dummy.flash_timer > 0 && dummy.hp > 0 ? sprites.dummy_flash : sprites.dummy;
  const scale = dummy.def.scale;
  const width = sprite.width * scale;
  const height = sprite.height * scale;
  const draw_x = -Math.round(width * dummy.def.anchor.x);
  const draw_y = -Math.round(height * dummy.def.anchor.y);

  if (dummy.hp === 0) {
    context.save();
    context.globalAlpha = 0.55;
    context.translate(foot_x, foot_y + 6);
    context.rotate((75 * Math.PI) / 180);
    context.imageSmoothingEnabled = false;
    context.drawImage(sprite, draw_x, draw_y, width, height);
    context.restore();
    return;
  }

  context.drawImage(sprite, foot_x + draw_x + shake, foot_y + draw_y, width, height);

  const pip_width = 8;
  const pip_height = 4;
  const pip_gap = 2;
  const bar_width = dummy.max_hp * pip_width + (dummy.max_hp - 1) * pip_gap;
  const bar_x = foot_x - Math.round(bar_width / 2);
  const bar_y = foot_y + draw_y - 8;

  context.fillStyle = "#14171f";
  context.fillRect(bar_x - 2, bar_y - 2, bar_width + 4, pip_height + 4);
  for (let i = 0; i < dummy.max_hp; i += 1) {
    context.fillStyle = i < dummy.hp ? "#d94a4a" : "#262b38";
    context.fillRect(bar_x + i * (pip_width + pip_gap), bar_y, pip_width, pip_height);
  }
}

function get_player_sprite(player, swing, charge, swing_ability, sprites) {
  if (charge.phase === "charging") {
    return sprites.hero_basic_attack[0];
  }
  if (swing.phase !== "swinging") {
    return player.is_facing_up ? sprites.hero_back : sprites.hero;
  }
  const { start: active_start, end: active_end } = get_active_window(swing_ability);
  const active_mid = (active_start + active_end) / 2;
  if (swing.elapsed < active_start) return sprites.hero_basic_attack[0];
  if (swing.elapsed < active_mid) return sprites.hero_basic_attack[1];
  if (swing.elapsed < active_end) return sprites.hero_basic_attack[2];
  return sprites.hero_basic_attack[3];
}

function draw_player(context, player, swing, charge, sprites) {
  const foot_x = Math.round(player.x);
  const foot_y = Math.round(player.y * PROJECTION_Y);
  const walk_bob = player.is_moving ? Math.round(Math.abs(Math.sin(player.walk_phase)) * 4) : 0;
  const is_busy = swing.phase === "swinging" || charge.phase === "charging" || charge.phase === "active" || charge.phase === "recovery";
  const idle_bob = !player.is_moving && !is_busy ? Math.round(Math.sin(player.idle_time * 3.2) * 1.5) : 0;
  const bob = walk_bob + idle_bob;
  const swing_ability = get_ability(player.def, "basic_attack");
  const charge_ability = get_ability(player.def, "charge_attack");

  draw_shadow(context, foot_x, foot_y);
  draw_slash_sector(context, foot_x, foot_y, swing, swing_ability);
  draw_charge_ring(context, foot_x, foot_y, charge, charge_ability);
  context.imageSmoothingEnabled = false;

  let player_sprite;
  let facing = player.facing;
  if (charge.phase === "active" || charge.phase === "recovery") {
    player_sprite = sprites.hero_charge_attack[get_charge_attack_release_frame(charge, sprites.hero_charge_attack.length, charge_ability)];
    facing = 1;
  } else {
    player_sprite = get_player_sprite(player, swing, charge, swing_ability, sprites);
  }
  const scale = player.def.scale;
  const player_width = player_sprite.width * scale;
  const player_height = player_sprite.height * scale;
  const draw_x = -Math.round(player_width * player.def.anchor.x);
  const draw_y = -Math.round(player_height * player.def.anchor.y);
  context.save();
  context.translate(foot_x, foot_y - bob);
  context.scale(facing, 1);
  context.imageSmoothingEnabled = false;
  context.drawImage(player_sprite, draw_x, draw_y, player_width, player_height);
  context.restore();
}

function draw_hud(context, dummy) {
  context.fillStyle = "#cfd6e4";
  context.font = "14px ui-monospace, SFMono-Regular, Menlo, monospace";
  context.textAlign = "left";
  context.textBaseline = "alphabetic";
  context.fillText(`Hits: ${dummy.hit_count}`, 16, 26);
}

export function render_game(context, state, sprites, camera) {
  context.clearRect(0, 0, camera.viewport_width, camera.viewport_height);
  context.fillStyle = "#14171f";
  context.fillRect(0, 0, camera.viewport_width, camera.viewport_height);

  context.save();
  context.translate(Math.round(camera.viewport_width / 2), Math.round(camera.viewport_height / 2));
  context.scale(camera.zoom, camera.zoom);
  context.translate(-Math.round(camera.x), -Math.round(camera.y));

  draw_room(context, sprites);

  // 3/4 perspective Y-sort: lower Y renders behind higher Y
  if (state.dummy.y <= state.player.y) {
    draw_dummy(context, state.dummy, sprites);
    draw_player(context, state.player, state.swing, state.charge, sprites);
  } else {
    draw_player(context, state.player, state.swing, state.charge, sprites);
    draw_dummy(context, state.dummy, sprites);
  }

  context.restore();

  draw_hud(context, state.dummy);
}
