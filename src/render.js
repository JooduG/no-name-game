import { SWING_ACTIVE_END, SWING_ACTIVE_START, is_swing_active } from "./abilities.js";
import { SPRITE_SCALE, bake_sprite, load_image, make_solid_palette } from "./sprites.js";
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  FLOOR_TILE,
  PROJECTION_Y,
  ROOM_COLUMNS,
  ROOM_LEFT,
  ROOM_PALETTE,
  ROOM_SCREEN_HEIGHT,
  ROOM_TOP,
  ROOM_WORLD_HEIGHT,
  ROOM_WORLD_WIDTH,
  SHADOW_PALETTE,
  SHADOW_SPRITE,
  TILE_SIZE,
  WALL_HEIGHT,
  WALL_TILE,
} from "./world.js";

function resolve_sprite(source, palette) {
  return typeof source === "string" ? load_image(source) : bake_sprite(source, palette);
}

export async function load_game_sprites(hero, dummy) {
  const white_dummy_palette = make_solid_palette(dummy.palette, "#ffffff");
  const [hero_idle, swing_0, swing_1, swing_2, slash, dummy_idle, dummy_flash, dummy_broken] = await Promise.all([
    resolve_sprite(hero.sprites.idle, hero.palette),
    resolve_sprite(hero.sprites.swing_0, hero.palette),
    resolve_sprite(hero.sprites.swing_1, hero.palette),
    resolve_sprite(hero.sprites.swing_2, hero.palette),
    resolve_sprite(hero.sprites.slash, hero.palette),
    resolve_sprite(dummy.sprites.idle, dummy.palette),
    resolve_sprite(dummy.sprites.idle, white_dummy_palette),
    resolve_sprite(dummy.sprites.broken, dummy.palette),
  ]);
  return {
    hero: hero_idle,
    hero_swing: [swing_0, swing_1, swing_2],
    slash,
    dummy: dummy_idle,
    dummy_flash,
    dummy_broken,
    floor: bake_sprite(FLOOR_TILE, ROOM_PALETTE),
    wall: bake_sprite(WALL_TILE, ROOM_PALETTE),
    shadow: bake_sprite(SHADOW_SPRITE, SHADOW_PALETTE),
  };
}

function draw_room(context, sprites) {
  const wall_top = ROOM_TOP - WALL_HEIGHT;
  const floor_height = Math.round(ROOM_SCREEN_HEIGHT);
  const floor_tile_width = sprites.floor.width * SPRITE_SCALE;
  const floor_tile_height = sprites.floor.height * SPRITE_SCALE;
  const floor_rows = Math.ceil(floor_height / floor_tile_height);

  context.imageSmoothingEnabled = false;

  for (let col = 0; col < ROOM_COLUMNS; col += 1) {
    context.drawImage(sprites.wall, ROOM_LEFT + col * TILE_SIZE, wall_top, TILE_SIZE, WALL_HEIGHT);
  }

  context.save();
  context.beginPath();
  context.rect(ROOM_LEFT, ROOM_TOP, ROOM_WORLD_WIDTH, floor_height);
  context.clip();
  for (let row = 0; row < floor_rows; row += 1) {
    const tile_y = ROOM_TOP + row * floor_tile_height;
    for (let col = 0; col < ROOM_COLUMNS; col += 1) {
      const tile_x = ROOM_LEFT + col * floor_tile_width;
      context.drawImage(sprites.floor, tile_x, tile_y, floor_tile_width, floor_tile_height);
    }
  }
  context.restore();

  context.strokeStyle = "#1e222c";
  context.lineWidth = 4;
  context.strokeRect(ROOM_LEFT, wall_top, ROOM_WORLD_WIDTH, WALL_HEIGHT + floor_height);
}

function draw_dummy(context, dummy, sprites) {
  const foot_x = Math.round(ROOM_LEFT + dummy.x);
  const foot_y = Math.round(ROOM_TOP + dummy.y * PROJECTION_Y);
  const shake = dummy.flash_timer > 0 ? Math.round(Math.sin(dummy.flash_timer * 90) * 4) : 0;

  const shadow_width = sprites.shadow.width * SPRITE_SCALE;
  const shadow_height = sprites.shadow.height * SPRITE_SCALE;
  context.imageSmoothingEnabled = false;
  context.drawImage(sprites.shadow, foot_x - Math.round(shadow_width / 2), foot_y - Math.round(shadow_height / 2), shadow_width, shadow_height);

  const sprite = dummy.hp === 0 ? sprites.dummy_broken : dummy.flash_timer > 0 ? sprites.dummy_flash : sprites.dummy;
  const scale = dummy.def.scale;
  const width = sprite.width * scale;
  const height = sprite.height * scale;
  const draw_x = foot_x - Math.round(width * dummy.def.anchor.x) + shake;
  const draw_y = foot_y - Math.round(height * dummy.def.anchor.y);
  context.drawImage(sprite, draw_x, draw_y, width, height);

  if (dummy.hp > 0) {
    const pip_width = 8;
    const pip_height = 4;
    const pip_gap = 2;
    const bar_width = dummy.max_hp * pip_width + (dummy.max_hp - 1) * pip_gap;
    const bar_x = foot_x - Math.round(bar_width / 2);
    const bar_y = draw_y - 8;

    context.fillStyle = "#14171f";
    context.fillRect(bar_x - 2, bar_y - 2, bar_width + 4, pip_height + 4);
    for (let i = 0; i < dummy.max_hp; i += 1) {
      context.fillStyle = i < dummy.hp ? "#d94a4a" : "#262b38";
      context.fillRect(bar_x + i * (pip_width + pip_gap), bar_y, pip_width, pip_height);
    }
  }
}

function get_hero_sprite(swing, sprites) {
  if (swing.phase !== "swinging") return sprites.hero;
  if (swing.elapsed < SWING_ACTIVE_START) return sprites.hero_swing[0];
  if (swing.elapsed < SWING_ACTIVE_END) return sprites.hero_swing[1];
  return sprites.hero_swing[2];
}

function draw_player(context, player, swing, sprites) {
  const foot_x = Math.round(ROOM_LEFT + player.x);
  const foot_y = Math.round(ROOM_TOP + player.y * PROJECTION_Y);
  const bob = player.is_moving ? Math.round(Math.abs(Math.sin(player.walk_phase)) * 4) : 0;

  const shadow_width = sprites.shadow.width * SPRITE_SCALE;
  const shadow_height = sprites.shadow.height * SPRITE_SCALE;
  context.imageSmoothingEnabled = false;
  context.drawImage(sprites.shadow, foot_x - Math.round(shadow_width / 2), foot_y - Math.round(shadow_height / 2), shadow_width, shadow_height);

  const hero_sprite = get_hero_sprite(swing, sprites);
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

  if (is_swing_active(swing)) {
    const screen_angle = Math.atan2(Math.sin(swing.aim_angle) * PROJECTION_Y, Math.cos(swing.aim_angle));
    const slash_scale = SPRITE_SCALE / 2;
    const slash_width = sprites.slash.width * slash_scale;
    const slash_height = sprites.slash.height * slash_scale;
    context.save();
    context.translate(foot_x, foot_y - bob - Math.round(hero_height * 0.45));
    context.rotate(screen_angle);
    context.imageSmoothingEnabled = false;
    context.drawImage(sprites.slash, Math.round(hero_width * 0.375), -Math.round(slash_height / 2), slash_width, slash_height);
    context.restore();
  }
}

function draw_rulers(context) {
  const floor_height = Math.round(ROOM_SCREEN_HEIGHT);
  const bottom_y = ROOM_TOP + floor_height + 4;
  const left_x = ROOM_LEFT - 4;
  const minor_step = 16;

  context.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
  context.textAlign = "center";
  context.textBaseline = "top";
  for (let wx = 0; wx <= ROOM_WORLD_WIDTH; wx += minor_step) {
    const is_major = wx % TILE_SIZE === 0;
    const x = ROOM_LEFT + wx;
    context.fillStyle = is_major ? "#8b97b0" : "#485164";
    context.fillRect(x, bottom_y, 1, is_major ? 8 : 4);
    if (is_major) {
      context.fillText(String(wx), x, bottom_y + 10);
    }
  }

  context.textAlign = "right";
  context.textBaseline = "middle";
  for (let wy = 0; wy <= ROOM_WORLD_HEIGHT; wy += minor_step) {
    const is_major = wy % TILE_SIZE === 0;
    const y = ROOM_TOP + floor_height - Math.round(wy * PROJECTION_Y);
    context.fillStyle = is_major ? "#8b97b0" : "#485164";
    context.fillRect(left_x - (is_major ? 8 : 4), y, is_major ? 8 : 4, 1);
    if (is_major) {
      context.fillText(String(wy), left_x - 11, y);
    }
  }

  context.fillStyle = "#7d879c";
  context.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
  context.textAlign = "right";
  context.textBaseline = "alphabetic";
  context.fillText("1 tile = 64px (16 sprite px)", CANVAS_WIDTH - 16, 26);

  context.textAlign = "left";
}

function draw_hud(context, dummy) {
  context.fillStyle = "#cfd6e4";
  context.font = "14px ui-monospace, SFMono-Regular, Menlo, monospace";
  context.fillText(`Hits: ${dummy.hit_count}`, 16, 26);
}

export function render_game(context, state, sprites) {
  context.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  context.fillStyle = "#14171f";
  context.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  draw_room(context, sprites);
  draw_rulers(context);

  // 3/4 perspective Y-sort: lower Y renders behind higher Y
  if (state.dummy.y <= state.player.y) {
    draw_dummy(context, state.dummy, sprites);
    draw_player(context, state.player, state.swing, sprites);
  } else {
    draw_player(context, state.player, state.swing, sprites);
    draw_dummy(context, state.dummy, sprites);
  }

  draw_hud(context, state.dummy);
}
