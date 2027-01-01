import { get_active_window, get_volley_angles, half_arc_radians } from "./combat.js";
import { BASE_RIG, compute_rig_pose } from "./entities/character/character.js";
import { WEAPON_LIST, get_weapon } from "./entities/weapons/index.js";
import { is_muted } from "./sound.js";
import { TILE, get_map } from "./world/maps.js";
import { FLOOR_TILE, PROJECTION_Y, ROOM_COLUMNS, ROOM_SCREEN_HEIGHT, ROOM_WORLD_WIDTH, TILE_SIZE, WALL_HEIGHT, WALL_TILE, WORLD_TILES } from "./world/world.js";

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

function make_tinted_canvas(image, color) {
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext("2d");
  context.drawImage(image, 0, 0);
  context.globalCompositeOperation = "multiply";
  context.fillStyle = color;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.globalCompositeOperation = "destination-in";
  context.drawImage(image, 0, 0);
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

const SPIN_RING_WHITE_WIDTH = 10;
const SPIN_RING_STEEL_WIDTH = 16;
const SPIN_RING_ALPHA = 0.55;
const SPIN_FLASH_ALPHA = 1;

const VOLLEY_TELEGRAPH_RADIUS = 72;
const VOLLEY_TELEGRAPH_ALPHA = 0.6;
const ARROW_DRAW_HEIGHT = 24;
const ARROW_LENGTH = 18;
const ARROW_HEAD_LENGTH = 6;
const ARROW_COLOR = "#eef4fa";

const RIG_BUFFER_SIZE = 144;
const RIG_ORIGIN_X = 72;
const RIG_ORIGIN_Y = 108;
let rig_buffer = null;

function get_rig_buffer() {
  if (!rig_buffer) {
    rig_buffer = document.createElement("canvas");
    rig_buffer.width = RIG_BUFFER_SIZE;
    rig_buffer.height = RIG_BUFFER_SIZE;
  }
  return rig_buffer;
}

async function load_entity_sprites(entity) {
  const loaded = {};
  await Promise.all(
    Object.entries(entity.sprites).map(async ([key, value]) => {
      if (Array.isArray(value)) {
        loaded[key] = await Promise.all(value.map((url) => load_image(url)));
      } else {
        loaded[key] = await load_image(value);
      }
    }),
  );
  if (loaded.hurt) {
    loaded.hurt_flash = make_white_silhouette(loaded.hurt);
  }
  return loaded;
}

async function load_rig_sprites(player_def) {
  const loaded = {};
  await Promise.all(
    Object.entries(player_def.sprites).map(async ([key, url]) => {
      loaded[key] = await load_image(url);
    }),
  );
  loaded.flashes = {};
  for (const [key, img] of Object.entries(loaded)) {
    if (img instanceof HTMLImageElement) {
      loaded.flashes[key] = make_white_silhouette(img);
    }
  }
  const tunic = player_def.rig?.tunic;
  if (tunic && loaded[tunic.sprite]) {
    loaded.tunic_variants = tunic.variants.map((variant) => (variant.color ? make_tinted_canvas(loaded[tunic.sprite], variant.color) : null));
  }
  return loaded;
}

async function load_weapon_sprites(weapons) {
  const sprites = {};
  const flashes = {};
  await Promise.all(
    weapons
      .filter((weapon) => weapon.sprite_url)
      .map(async (weapon) => {
        const img = await load_image(weapon.sprite_url);
        sprites[weapon.id] = img;
        flashes[weapon.id] = make_white_silhouette(img);
      }),
  );
  return { sprites, flashes };
}

export async function load_game_sprites(player_def, dummy, slime) {
  const world_tile_entries = await Promise.all(Object.entries(WORLD_TILES).map(async ([key, url]) => [key, await load_image(url)]));
  const world_tiles = Object.fromEntries(world_tile_entries);
  const [rig_sprites, weapon_assets, dummy_idle, slime_sprites, floor, wall] = await Promise.all([
    load_rig_sprites(player_def),
    load_weapon_sprites(WEAPON_LIST),
    load_image(dummy.sprites.idle),
    slime ? load_entity_sprites(slime) : Promise.resolve(null),
    load_image(FLOOR_TILE),
    load_image(WALL_TILE),
  ]);
  return {
    rig: rig_sprites,
    weapons: weapon_assets.sprites,
    weapon_flashes: weapon_assets.flashes,
    dummy: dummy_idle,
    dummy_flash: make_white_silhouette(dummy_idle),
    slime: slime_sprites,
    floor,
    wall,
    world: world_tiles,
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

function draw_spin_ring(context, foot_x, foot_y, charge, ability) {
  if (!ability) return;
  if (charge.phase === "charging") {
    const radius = charge.radius;
    const mid = Math.max(0, radius - SPIN_RING_WHITE_WIDTH);
    const inner = Math.max(0, mid - SPIN_RING_STEEL_WIDTH);

    context.save();
    context.globalAlpha = SPIN_RING_ALPHA;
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
    const inner = Math.max(0, radius - SPIN_RING_WHITE_WIDTH - SPIN_RING_STEEL_WIDTH);
    const alpha = SPIN_FLASH_ALPHA * (1 - t);

    context.save();
    context.globalAlpha = alpha;
    context.translate(foot_x, foot_y);
    context.scale(1, PROJECTION_Y);
    fill_annular_sector(context, inner, radius, 0, Math.PI * 2, SLASH_COLOR_WHITE);
    context.restore();
  }
}

function draw_volley_telegraph(context, foot_x, foot_y, player, charge, ability) {
  if (!ability || charge.phase !== "charging" || charge.shot_count <= 0) return;
  const angles = get_volley_angles(player.aim_angle, charge.shot_count, ability.spread_degrees);
  const half_spread = half_arc_radians(ability.spread_degrees);

  context.save();
  context.globalAlpha = VOLLEY_TELEGRAPH_ALPHA;
  context.translate(foot_x, foot_y);
  context.scale(1, PROJECTION_Y);
  context.strokeStyle = SLASH_COLOR_WHITE;
  context.lineWidth = 2;

  context.beginPath();
  context.arc(0, 0, VOLLEY_TELEGRAPH_RADIUS, player.aim_angle - half_spread, player.aim_angle + half_spread);
  context.stroke();

  context.strokeStyle = SLASH_COLOR_STEEL;
  context.lineWidth = 1.5;
  for (const angle of angles) {
    context.beginPath();
    context.moveTo(0, 0);
    context.lineTo(Math.cos(angle) * VOLLEY_TELEGRAPH_RADIUS, Math.sin(angle) * VOLLEY_TELEGRAPH_RADIUS);
    context.stroke();
  }
  context.restore();
}

function draw_projectiles(context, projectiles) {
  if (projectiles.length === 0) return;
  context.save();
  context.strokeStyle = ARROW_COLOR;
  context.fillStyle = ARROW_COLOR;
  context.lineWidth = 2;
  for (const projectile of projectiles) {
    const tip_x = projectile.x;
    const tip_y = projectile.y * PROJECTION_Y - ARROW_DRAW_HEIGHT;
    const dir_x = Math.cos(projectile.angle);
    const dir_y = Math.sin(projectile.angle) * PROJECTION_Y;
    const len = Math.hypot(dir_x, dir_y) || 1;
    const ux = dir_x / len;
    const uy = dir_y / len;
    const tail_x = tip_x - ux * ARROW_LENGTH;
    const tail_y = tip_y - uy * ARROW_LENGTH;

    context.beginPath();
    context.moveTo(tail_x, tail_y);
    context.lineTo(tip_x, tip_y);
    context.stroke();

    const perp_x = -uy;
    const perp_y = ux;
    context.beginPath();
    context.moveTo(tip_x, tip_y);
    context.lineTo(tip_x - ux * ARROW_HEAD_LENGTH + perp_x * 3, tip_y - uy * ARROW_HEAD_LENGTH + perp_y * 3);
    context.lineTo(tip_x - ux * ARROW_HEAD_LENGTH - perp_x * 3, tip_y - uy * ARROW_HEAD_LENGTH - perp_y * 3);
    context.closePath();
    context.fill();
  }
  context.restore();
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

function draw_player(context, player, swing, charge, sprites, rig_state) {
  const foot_x = Math.round(player.x);
  const foot_y = Math.round(player.y * PROJECTION_Y);
  const rig = player.def.rig ?? BASE_RIG;
  const rig_sprites = sprites.rig;
  const weapon = get_weapon(rig_state?.weapon);
  const basic_ability = weapon.basic_attack;
  const charge_ability = weapon.charge_attack;

  draw_shadow(context, foot_x, foot_y);
  if (basic_ability?.kind === "slash") {
    draw_slash_sector(context, foot_x, foot_y, swing, basic_ability);
  }
  if (charge_ability?.kind === "spin") {
    draw_spin_ring(context, foot_x, foot_y, charge, charge_ability);
  } else if (charge_ability?.kind === "volley") {
    draw_volley_telegraph(context, foot_x, foot_y, player, charge, charge_ability);
  }

  const pose = compute_rig_pose(player, swing, charge, weapon);
  const sorted_parts = Object.entries(rig.parts).sort(([, a], [, b]) => a.z_index - b.z_index);
  const use_flash = player.flash_timer > 0;
  const tunic_index = rig_state?.tunic_index ?? 0;
  const tunic_canvas = rig_sprites.tunic_variants?.[tunic_index] ?? null;

  const buffer = get_rig_buffer();
  const bctx = buffer.getContext("2d");
  bctx.clearRect(0, 0, RIG_BUFFER_SIZE, RIG_BUFFER_SIZE);
  bctx.save();
  bctx.translate(RIG_ORIGIN_X, RIG_ORIGIN_Y);
  bctx.scale(player.facing * (pose.body_scale_x ?? 1), 1);
  bctx.imageSmoothingEnabled = false;

  for (const [part_id, part_def] of sorted_parts) {
    const part_pose = pose.parts[part_id];
    const part_img = use_flash ? (rig_sprites.flashes?.[part_def.sprite] ?? rig_sprites[part_def.sprite]) : rig_sprites[part_def.sprite];
    if (!part_img || !part_pose) continue;

    bctx.save();
    bctx.translate(part_pose.x, part_pose.y);
    bctx.rotate(part_pose.angle);
    bctx.drawImage(part_img, -part_def.pivot.x, -part_def.pivot.y);

    if (part_id === rig.tunic?.attach_to && tunic_canvas) {
      const draw_tunic = use_flash ? (rig_sprites.flashes?.[rig.tunic.sprite] ?? tunic_canvas) : tunic_canvas;
      bctx.drawImage(draw_tunic, -part_def.pivot.x, -part_def.pivot.y);
    }

    if (part_id === weapon.attach_to && pose.weapon) {
      const weapon_img = use_flash ? (sprites.weapon_flashes[pose.weapon.id] ?? sprites.weapons[pose.weapon.id]) : sprites.weapons[pose.weapon.id];
      if (weapon_img) {
        bctx.save();
        bctx.translate(pose.weapon.hand_offset.x, pose.weapon.hand_offset.y);
        bctx.rotate(pose.weapon.angle);
        bctx.drawImage(weapon_img, -pose.weapon.grip.x, -pose.weapon.grip.y);
        bctx.restore();
      }
    }

    bctx.restore();
  }

  bctx.restore();

  context.save();
  if (player.invuln_timer > 0 && Math.floor(player.invuln_timer * 14) % 2 === 0) {
    context.globalAlpha = 0.55;
  }
  context.imageSmoothingEnabled = false;
  context.drawImage(buffer, foot_x - RIG_ORIGIN_X, foot_y - RIG_ORIGIN_Y);
  context.restore();
}

function draw_slime_telegraph(context, foot_x, foot_y, slime) {
  const pulse = 0.5 + 0.5 * Math.sin(slime.phase_elapsed * 24);
  const angle = slime.lunge_aim_angle;
  context.save();
  context.translate(foot_x, foot_y);
  context.scale(1, PROJECTION_Y);
  context.globalAlpha = 0.35 + pulse * 0.25;
  context.strokeStyle = "#e85445";
  context.fillStyle = "rgba(232, 84, 69, 0.22)";
  context.lineWidth = 2;
  context.beginPath();
  context.arc(0, 0, 26, 0, Math.PI * 2);
  context.fill();
  context.stroke();

  context.beginPath();
  context.moveTo(0, 0);
  context.lineTo(Math.cos(angle) * 58, Math.sin(angle) * 58);
  context.stroke();
  context.restore();
}

function draw_slime(context, slime, sprites) {
  const slime_sprites = sprites.slime;
  if (!slime || !slime_sprites) return;
  if (slime.phase === "dead" && slime.death_timer <= 0) return;

  const foot_x = Math.round(slime.x);
  const foot_y = Math.round(slime.y * PROJECTION_Y);
  const air_y = Math.round(slime.hop_height ?? 0);

  if (slime.phase !== "dead") {
    const shadow_scale = Math.max(0.55, 1 - air_y / 60);
    context.fillStyle = SHADOW_COLOR;
    context.beginPath();
    context.ellipse(foot_x, foot_y, SHADOW_RADIUS_X * shadow_scale, SHADOW_RADIUS_Y * shadow_scale, 0, 0, Math.PI * 2);
    context.fill();
  }

  if (slime.phase === "telegraph") {
    draw_slime_telegraph(context, foot_x, foot_y, slime);
  }

  let sprite;
  let alpha = 1;
  if (slime.phase === "dead") {
    sprite = slime_sprites.death;
    alpha = Math.max(0, slime.death_timer / slime.def.death_fade_duration);
  } else if (slime.hurt_timer > 0) {
    sprite = slime.flash_timer > 0 && slime_sprites.hurt_flash ? slime_sprites.hurt_flash : slime_sprites.hurt;
  } else if (slime.phase === "telegraph") {
    sprite = slime_sprites.telegraph;
  } else if (slime.phase === "lunge") {
    sprite = slime_sprites.lunge;
  } else if (slime.phase === "squash") {
    sprite = slime_sprites.squash;
  } else if (slime.phase === "hop") {
    sprite = slime.is_facing_up ? slime_sprites.back : slime_sprites.hop;
  } else if (slime.phase === "land") {
    sprite = slime_sprites.land;
  } else {
    sprite = slime.is_facing_up ? slime_sprites.back : slime_sprites.idle;
  }

  const scale = slime.def.scale;
  const width = sprite.width * scale;
  const height = sprite.height * scale;
  const draw_x = -Math.round(width * slime.def.anchor.x);
  const draw_y = -Math.round(height * slime.def.anchor.y);

  context.save();
  context.globalAlpha = alpha;
  context.translate(foot_x, foot_y - air_y);
  context.scale(slime.facing, 1);
  context.imageSmoothingEnabled = false;
  context.drawImage(sprite, draw_x, draw_y, width, height);
  context.restore();

  if (slime.hp > 0 && slime.hp < slime.max_hp) {
    const pip_width = 7;
    const pip_height = 4;
    const pip_gap = 2;
    const bar_width = slime.max_hp * pip_width + (slime.max_hp - 1) * pip_gap;
    const bar_x = foot_x - Math.round(bar_width / 2);
    const bar_y = foot_y - air_y + draw_y - 8;

    context.fillStyle = "#14171f";
    context.fillRect(bar_x - 2, bar_y - 2, bar_width + 4, pip_height + 4);
    for (let i = 0; i < slime.max_hp; i += 1) {
      context.fillStyle = i < slime.hp ? "#78d94a" : "#262b38";
      context.fillRect(bar_x + i * (pip_width + pip_gap), bar_y, pip_width, pip_height);
    }
  }
}

const HEART_SHAPE = ["01100110", "11111111", "11111111", "11111111", "01111110", "00111100", "00011000"];

function draw_heart(context, x, y, fill_hp) {
  const pixel = 2;
  for (let row = 0; row < HEART_SHAPE.length; row += 1) {
    const line = HEART_SHAPE[row];
    for (let col = 0; col < line.length; col += 1) {
      if (line[col] !== "1") continue;
      if (fill_hp >= 2 || (fill_hp === 1 && col < 4)) {
        context.fillStyle = "#d94a4a";
      } else {
        context.fillStyle = "#2c3242";
      }
      context.fillRect(x + col * pixel, y + row * pixel, pixel, pixel);
    }
  }
}

function draw_hud(context, state) {
  const total_hearts = Math.ceil(state.player.max_hp / 2);
  const text_x = 16 + total_hearts * 20 + 14;
  const wave = (state.slime?.level ?? 0) + 1;
  const weapon_name = get_weapon(state.rig?.weapon).name;
  const weapon_keys = WEAPON_LIST.map((_, i) => i + 1).join("/");
  const tunic_name = state.player.def.rig?.tunic?.variants[state.rig?.tunic_index ?? 0]?.name ?? "Bare";
  const hud_text = `Wave: ${wave}  |  Hits: ${state.dummy.hit_count}  |  Weapon: ${weapon_name} [Tab / ${weapon_keys}]  |  Tunic: ${tunic_name} [T]  |  ${is_muted() ? "Muted" : "Sound"} [M]`;

  context.font = "14px ui-monospace, SFMono-Regular, Menlo, monospace";
  const text_width = context.measureText(hud_text).width;
  context.fillStyle = "rgba(15, 19, 28, 0.72)";
  context.fillRect(8, 8, text_x + text_width + 12, 26);
  context.strokeStyle = "rgba(140, 160, 195, 0.32)";
  context.lineWidth = 1;
  context.strokeRect(8, 8, text_x + text_width + 12, 26);

  for (let i = 0; i < total_hearts; i += 1) {
    const heart_hp = Math.min(2, Math.max(0, state.player.hp - i * 2));
    draw_heart(context, 16 + i * 20, 14, heart_hp);
  }

  context.fillStyle = "#e4eaf4";
  context.textAlign = "left";
  context.textBaseline = "alphabetic";
  context.fillText(hud_text, text_x, 26);
}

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

function draw_animated_water_tile(context, tile_x, tile_y, tile_h, world_time, is_shallow, col, row) {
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

function draw_shoreline_edges(context, map, c, r, tx, ty, tile_h) {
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

function draw_autotiled_path_tile(context, map, c, r, tx, ty, tile_h) {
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

function draw_grounded_stepping_stone(context, tx, ty, tile_h, world_time, col, row) {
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

function draw_wooden_bridge_tile(context, map, c, r, tile_x, tile_y, tile_h) {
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

function draw_tile_map(context, map, world_sprites, world_time, player) {
  const tile_h = Math.round(TILE_SIZE * PROJECTION_Y);
  context.imageSmoothingEnabled = false;

  for (let r = 0; r < map.rows; r += 1) {
    const ty = r * tile_h;
    for (let c = 0; c < map.cols; c += 1) {
      const tx = c * TILE_SIZE;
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
        draw_autotiled_path_tile(context, map, c, r, tx, ty, tile_h);
      } else if (t === TILE.WATER) {
        draw_animated_water_tile(context, tx, ty, tile_h, world_time, false, c, r);
        draw_shoreline_edges(context, map, c, r, tx, ty, tile_h);
      } else if (t === TILE.SHALLOW_WATER) {
        draw_animated_water_tile(context, tx, ty, tile_h, world_time, true, c, r);
        draw_shoreline_edges(context, map, c, r, tx, ty, tile_h);
      } else if (t === TILE.BRIDGE) {
        draw_animated_water_tile(context, tx, ty, tile_h, world_time, false, c, r);
        draw_wooden_bridge_tile(context, map, c, r, tx, ty, tile_h);
      } else if (t === TILE.STEPPING_STONE) {
        draw_animated_water_tile(context, tx, ty, tile_h, world_time, true, c, r);
        draw_shoreline_edges(context, map, c, r, tx, ty, tile_h);
        draw_grounded_stepping_stone(context, tx, ty, tile_h, world_time, c, r);
      } else if (t === TILE.WOOD_FLOOR) {
        context.drawImage(world_sprites.wood_floor, tx, ty, TILE_SIZE, tile_h);
      } else if (t === TILE.WALL) {
        draw_interior_stone_wall_tile(context, tx, ty, tile_h);
      }
    }
  }

  // Ambient wildflowers / undervegetation on home map
  if (map.id === "home") {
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

  // Cozy interior floor rug, hearth, flour sacks & doorway welcome mat
  if (map.id === "mill_interior") {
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
}

function draw_house_and_wheel(context, house, world_sprites, world_time) {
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

function draw_tree(context, tree, world_sprites) {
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

function draw_furniture_item(context, item, world_sprites) {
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

export function render_game(context, state, sprites, camera) {
  context.clearRect(0, 0, camera.viewport_width, camera.viewport_height);
  context.fillStyle = "#14171f";
  context.fillRect(0, 0, camera.viewport_width, camera.viewport_height);

  context.save();
  context.translate(Math.round(camera.viewport_width / 2), Math.round(camera.viewport_height / 2));
  context.scale(camera.zoom, camera.zoom);
  context.translate(-Math.round(camera.x), -Math.round(camera.y));

  const active_map = state.map_id ? get_map(state.map_id) : null;
  if (active_map && sprites.world) {
    draw_tile_map(context, active_map, sprites.world, state.world_time ?? 0, state.player);

    const entities = [
      {
        y: state.player.y,
        draw: () => draw_player(context, state.player, state.swing, state.charge, sprites, state.rig),
      },
    ];

    if (active_map.id !== "mill_interior") {
      entities.push({ y: state.dummy.y, draw: () => draw_dummy(context, state.dummy, sprites) });
      if (state.slime && state.slime_enabled !== false) {
        entities.push({
          y: state.slime.y,
          draw: () => draw_slime(context, state.slime, sprites),
        });
      }
    }

    if (active_map.house) {
      entities.push({
        y: active_map.house.y,
        draw: () => draw_house_and_wheel(context, active_map.house, sprites.world, state.world_time ?? 0),
      });
    }

    for (const tree of active_map.trees ?? []) {
      entities.push({
        y: tree.y,
        draw: () => draw_tree(context, tree, sprites.world),
      });
    }

    for (const item of active_map.furniture ?? []) {
      entities.push({
        y: item.y,
        draw: () => draw_furniture_item(context, item, sprites.world),
      });
    }

    entities.sort((a, b) => a.y - b.y);
    for (const entity of entities) {
      entity.draw();
    }
  } else {
    draw_room(context, sprites);

    // 3/4 perspective Y-sort: lower Y renders behind higher Y
    const entities = [
      { y: state.dummy.y, draw: () => draw_dummy(context, state.dummy, sprites) },
      {
        y: state.player.y,
        draw: () => draw_player(context, state.player, state.swing, state.charge, sprites, state.rig),
      },
    ];
    if (state.slime && state.slime_enabled !== false) {
      entities.push({
        y: state.slime.y,
        draw: () => draw_slime(context, state.slime, sprites),
      });
    }
    entities.sort((a, b) => a.y - b.y);
    for (const entity of entities) {
      entity.draw();
    }
  }

  draw_projectiles(context, state.projectiles);

  context.restore();

  draw_hud(context, state);
}
