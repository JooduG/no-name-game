import { SWING_ACTIVE_END, SWING_ACTIVE_START } from "./abilities.js";
import { load_image, make_white_silhouette } from "./sprites.js";
import { FLOOR_TILE, PROJECTION_Y, ROOM_COLUMNS, ROOM_SCREEN_HEIGHT, ROOM_WORLD_WIDTH, TILE_SIZE, WALL_HEIGHT, WALL_TILE } from "./world.js";

const SHADOW_RADIUS_X = 24;
const SHADOW_RADIUS_Y = 8;
const SHADOW_COLOR = "rgba(10, 12, 16, 0.42)";

const SLASH_DRAW_SCALE = 0.75;
const SLASH_OFFSET_START = 48;
const SLASH_DRIFT_DISTANCE = 7;
const SLASH_ALPHA_START = 0.95;
const SLASH_ALPHA_ACTIVE_END = 0.45;
const SLASH_LINGER_END = 0.4;

export async function load_game_sprites(hero, dummy) {
  const [hero_idle, hero_back, swing_0, swing_1, swing_2, swing_3, slash, dummy_idle, floor, wall] = await Promise.all([
    load_image(hero.sprites.idle),
    load_image(hero.sprites.idle_back),
    load_image(hero.sprites.swing_0),
    load_image(hero.sprites.swing_1),
    load_image(hero.sprites.swing_2),
    load_image(hero.sprites.swing_3),
    load_image(hero.sprites.slash),
    load_image(dummy.sprites.idle),
    load_image(FLOOR_TILE),
    load_image(WALL_TILE),
  ]);
  return {
    hero: hero_idle,
    hero_back,
    hero_swing: [swing_0, swing_1, swing_2, swing_3],
    slash,
    dummy: dummy_idle,
    dummy_flash: make_white_silhouette(dummy_idle),
    floor,
    wall,
  };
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

  for (let col = 0; col < ROOM_COLUMNS; col += 1) {
    context.drawImage(sprites.wall, col * TILE_SIZE, -WALL_HEIGHT, TILE_SIZE, WALL_HEIGHT);
  }

  context.save();
  context.beginPath();
  context.rect(0, 0, ROOM_WORLD_WIDTH, floor_height);
  context.clip();
  for (let row = 0; row < floor_rows; row += 1) {
    const tile_y = row * floor_tile_height;
    for (let col = 0; col < ROOM_COLUMNS; col += 1) {
      context.drawImage(sprites.floor, col * TILE_SIZE, tile_y, TILE_SIZE, floor_tile_height);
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

function get_hero_sprite(player, swing, sprites) {
  if (swing.phase !== "swinging") {
    return player.is_facing_up ? sprites.hero_back : sprites.hero;
  }
  const active_mid = (SWING_ACTIVE_START + SWING_ACTIVE_END) / 2;
  if (swing.elapsed < SWING_ACTIVE_START) return sprites.hero_swing[0];
  if (swing.elapsed < active_mid) return sprites.hero_swing[1];
  if (swing.elapsed < SWING_ACTIVE_END) return sprites.hero_swing[2];
  return sprites.hero_swing[3];
}

function draw_player(context, player, swing, sprites) {
  const foot_x = Math.round(player.x);
  const foot_y = Math.round(player.y * PROJECTION_Y);
  const walk_bob = player.is_moving ? Math.round(Math.abs(Math.sin(player.walk_phase)) * 4) : 0;
  const idle_bob = !player.is_moving && swing.phase !== "swinging" ? Math.round(Math.sin(player.idle_time * 3.2) * 1.5) : 0;
  const bob = walk_bob + idle_bob;

  draw_shadow(context, foot_x, foot_y);
  context.imageSmoothingEnabled = false;

  const hero_sprite = get_hero_sprite(player, swing, sprites);
  const scale = player.def.scale;
  const hero_width = hero_sprite.width * scale;
  const hero_height = hero_sprite.height * scale;
  const draw_x = -Math.round(hero_width * player.def.anchor.x);
  const draw_y = -Math.round(hero_height * player.def.anchor.y);
  context.save();
  context.translate(foot_x, foot_y - bob);
  context.scale(player.facing, 1);
  context.imageSmoothingEnabled = false;
  context.drawImage(hero_sprite, draw_x, draw_y, hero_width, hero_height);
  context.restore();

  if (swing.phase === "swinging" && swing.elapsed >= SWING_ACTIVE_START && swing.elapsed < SLASH_LINGER_END) {
    let slash_offset;
    let slash_alpha;
    if (swing.elapsed < SWING_ACTIVE_END) {
      const t = Math.min(Math.max((swing.elapsed - SWING_ACTIVE_START) / (SWING_ACTIVE_END - SWING_ACTIVE_START), 0), 1);
      slash_offset = SLASH_OFFSET_START + SLASH_DRIFT_DISTANCE * t;
      slash_alpha = SLASH_ALPHA_START + (SLASH_ALPHA_ACTIVE_END - SLASH_ALPHA_START) * t;
    } else {
      const linger_t = Math.min(Math.max((swing.elapsed - SWING_ACTIVE_END) / (SLASH_LINGER_END - SWING_ACTIVE_END), 0), 1);
      slash_offset = SLASH_OFFSET_START + SLASH_DRIFT_DISTANCE;
      slash_alpha = SLASH_ALPHA_ACTIVE_END * (1 - linger_t);
    }
    const screen_angle = Math.atan2(Math.sin(swing.aim_angle) * PROJECTION_Y, Math.cos(swing.aim_angle));
    const slash_width = Math.round(sprites.slash.width * SLASH_DRAW_SCALE);
    const slash_height = Math.round(sprites.slash.height * SLASH_DRAW_SCALE);
    context.save();
    context.globalAlpha = slash_alpha;
    context.translate(foot_x, foot_y - bob - Math.round(hero_height * 0.45));
    context.rotate(screen_angle);
    context.imageSmoothingEnabled = false;
    context.drawImage(sprites.slash, Math.round(slash_offset - slash_width / 2), -Math.round(slash_height / 2), slash_width, slash_height);
    context.restore();
  }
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
    draw_player(context, state.player, state.swing, sprites);
  } else {
    draw_player(context, state.player, state.swing, sprites);
    draw_dummy(context, state.dummy, sprites);
  }

  context.restore();

  draw_hud(context, state.dummy);
}
