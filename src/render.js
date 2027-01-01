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
  for (let i = 0; i < total_hearts; i += 1) {
    const heart_hp = Math.min(2, Math.max(0, state.player.hp - i * 2));
    draw_heart(context, 16 + i * 20, 14, heart_hp);
  }

  context.fillStyle = "#cfd6e4";
  context.font = "14px ui-monospace, SFMono-Regular, Menlo, monospace";
  context.textAlign = "left";
  context.textBaseline = "alphabetic";
  const text_x = 16 + total_hearts * 20 + 14;
  const wave = (state.slime?.level ?? 0) + 1;
  const weapon_name = get_weapon(state.rig?.weapon).name;
  const weapon_keys = WEAPON_LIST.map((_, i) => i + 1).join("/");
  const tunic_name = state.player.def.rig?.tunic?.variants[state.rig?.tunic_index ?? 0]?.name ?? "Bare";
  const hud_text = `Wave: ${wave}  |  Hits: ${state.dummy.hit_count}  |  Weapon: ${weapon_name} [Tab / ${weapon_keys}]  |  Tunic: ${tunic_name} [T]  |  ${is_muted() ? "Muted" : "Sound"} [M]`;
  context.fillText(hud_text, text_x, 26);
}

function draw_animated_water_tile(context, tile_x, tile_y, tile_h, world_time, is_shallow, world_sprites, col, row) {
  context.drawImage(world_sprites.water, tile_x, tile_y, TILE_SIZE, tile_h);
  if (is_shallow) {
    context.fillStyle = "rgba(130, 210, 235, 0.28)";
    context.fillRect(tile_x, tile_y, TILE_SIZE, tile_h);
  }
  // Flowing southward river current lines
  const speed = is_shallow ? 14 : 26;
  const phase = (world_time * speed + col * 19 + row * 11) % tile_h;
  context.fillStyle = is_shallow ? "rgba(220, 245, 255, 0.35)" : "rgba(210, 240, 255, 0.45)";
  context.fillRect(tile_x + 12 + ((col * 17) % 14), tile_y + phase, 14, 2);
  const phase2 = (phase + tile_h * 0.5) % tile_h;
  context.fillRect(tile_x + 34 - ((row * 7) % 12), tile_y + phase2, 12, 2);
}

function draw_wooden_bridge_tile(context, tile_x, tile_y, tile_h) {
  // Base deck planks
  context.fillStyle = "#5c3b20";
  context.fillRect(tile_x, tile_y - 2, TILE_SIZE, tile_h + 4);
  for (let px = 0; px < TILE_SIZE; px += 8) {
    context.fillStyle = px % 16 === 0 ? "#8a5a32" : "#784c28";
    context.fillRect(tile_x + px, tile_y + 2, 7, tile_h - 4);
    context.fillStyle = "#422915";
    context.fillRect(tile_x + px + 7, tile_y + 2, 1, tile_h - 4);
  }
  // Top & bottom timber railings
  context.fillStyle = "#694121";
  context.fillRect(tile_x, tile_y - 5, TILE_SIZE, 5);
  context.fillRect(tile_x, tile_y + tile_h, TILE_SIZE, 5);
  context.fillStyle = "#9c6b3d";
  context.fillRect(tile_x, tile_y - 5, TILE_SIZE, 2);
  context.fillRect(tile_x, tile_y + tile_h, TILE_SIZE, 2);
  // Posts
  context.fillStyle = "#4a2e17";
  context.fillRect(tile_x + 2, tile_y - 9, 6, 10);
  context.fillRect(tile_x + TILE_SIZE - 8, tile_y - 9, 6, 10);
  context.fillRect(tile_x + 2, tile_y + tile_h - 2, 6, 10);
  context.fillRect(tile_x + TILE_SIZE - 8, tile_y + tile_h - 2, 6, 10);
}

function draw_tile_map(context, map, world_sprites, world_time) {
  const tile_h = Math.round(TILE_SIZE * PROJECTION_Y);
  context.imageSmoothingEnabled = false;

  for (let r = 0; r < map.rows; r += 1) {
    const ty = r * tile_h;
    for (let c = 0; c < map.cols; c += 1) {
      const tx = c * TILE_SIZE;
      const t = map.grid[r][c];
      if (t === TILE.GRASS) {
        context.drawImage(world_sprites.grass_light, tx, ty, TILE_SIZE, tile_h);
      } else if (t === TILE.FOREST) {
        context.drawImage(world_sprites.grass_dark, tx, ty, TILE_SIZE, tile_h);
      } else if (t === TILE.PATH) {
        context.drawImage(world_sprites.grass_light, tx, ty, TILE_SIZE, tile_h);
        context.drawImage(world_sprites.path, tx, ty, TILE_SIZE, tile_h);
      } else if (t === TILE.WATER) {
        draw_animated_water_tile(context, tx, ty, tile_h, world_time, false, world_sprites, c, r);
      } else if (t === TILE.SHALLOW_WATER) {
        draw_animated_water_tile(context, tx, ty, tile_h, world_time, true, world_sprites, c, r);
      } else if (t === TILE.BRIDGE) {
        draw_animated_water_tile(context, tx, ty, tile_h, world_time, false, world_sprites, c, r);
        draw_wooden_bridge_tile(context, tx, ty, tile_h);
      } else if (t === TILE.STEPPING_STONE) {
        draw_animated_water_tile(context, tx, ty, tile_h, world_time, true, world_sprites, c, r);
        context.drawImage(world_sprites.stepping_stone, tx, ty, TILE_SIZE, tile_h);
      } else if (t === TILE.WOOD_FLOOR) {
        context.drawImage(world_sprites.wood_floor, tx, ty, TILE_SIZE, tile_h);
      } else if (t === TILE.WALL) {
        context.drawImage(world_sprites.stone_wall, tx, ty, TILE_SIZE, tile_h);
      }
    }
  }

  // Ambient wildflowers / shrubs on home map
  if (map.id === "home") {
    for (let r = 2; r < map.rows - 1; r += 1) {
      for (let c = 1; c < map.cols - 2; c += 1) {
        const t = map.grid[r][c];
        if (t !== TILE.GRASS && t !== TILE.FOREST) continue;
        const hash = (r * 73 + c * 37) % 19;
        if (hash === 0 || hash === 5) {
          const fx = c * TILE_SIZE + 14 + ((hash * 7) % 30);
          const fy = r * tile_h + 10 + ((hash * 11) % 24);
          context.fillStyle = hash === 0 ? "#f2e088" : "#e892a8";
          context.fillRect(fx, fy, 3, 3);
          context.fillStyle = "#ffffff";
          context.fillRect(fx + 1, fy + 1, 1, 1);
        }
      }
    }
  }

  // Cozy interior floor rug & doorway welcome mat
  if (map.id === "mill_interior") {
    const rug_x = 3.5 * TILE_SIZE;
    const rug_y = 3.3 * tile_h;
    const rug_w = 3 * TILE_SIZE;
    const rug_h = 2.0 * tile_h;
    context.fillStyle = "#7a322d";
    context.fillRect(rug_x, rug_y, rug_w, rug_h);
    context.strokeStyle = "#c9a459";
    context.lineWidth = 3;
    context.strokeRect(rug_x + 4, rug_y + 4, rug_w - 8, rug_h - 8);
    // Warm sunlit doorway mat
    context.fillStyle = "rgba(255, 224, 150, 0.25)";
    context.fillRect(4 * TILE_SIZE, 6.9 * tile_h, 2 * TILE_SIZE, tile_h);
  }
}

function draw_waterwheel(context, wheel_x, wheel_y, world_time) {
  const cx = Math.round(wheel_x);
  const cy = Math.round(wheel_y * PROJECTION_Y);
  const radius = 26;
  const angle = world_time * 1.4;

  context.save();
  context.translate(cx, cy);

  // Outer rim
  context.strokeStyle = "#4d2f18";
  context.lineWidth = 6;
  context.beginPath();
  context.arc(0, 0, radius, 0, Math.PI * 2);
  context.stroke();

  context.strokeStyle = "#8a5a32";
  context.lineWidth = 3;
  context.beginPath();
  context.arc(0, 0, radius, 0, Math.PI * 2);
  context.stroke();

  // Rotating spokes & paddles
  for (let i = 0; i < 8; i += 1) {
    const a = angle + (i * Math.PI) / 4;
    const px = Math.cos(a) * radius;
    const py = Math.sin(a) * radius;
    context.strokeStyle = "#784c28";
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(0, 0);
    context.lineTo(px, py);
    context.stroke();
    // Paddle
    context.fillStyle = "#5c3b20";
    context.fillRect(px - 3, py - 3, 6, 6);
  }

  // Hub
  context.fillStyle = "#3b2312";
  context.beginPath();
  context.arc(0, 0, 5, 0, Math.PI * 2);
  context.fill();
  context.restore();

  // Splash foam beneath the wheel
  const splash = (Math.sin(world_time * 8) * 0.5 + 0.5) * 6;
  context.fillStyle = "rgba(220, 245, 255, 0.65)";
  context.fillRect(cx - 14 - splash * 0.4, cy + radius - 4, 28 + splash * 0.8, 4);
}

function draw_house_and_wheel(context, house, world_sprites, world_time) {
  const foot_x = Math.round(house.x);
  const foot_y = Math.round(house.y * PROJECTION_Y);
  const w = house.width;
  const h = house.height;
  // Ground shadow
  context.fillStyle = "rgba(10, 12, 16, 0.32)";
  context.beginPath();
  context.ellipse(foot_x, foot_y + 4, w * 0.46, 18, 0, 0, Math.PI * 2);
  context.fill();

  context.imageSmoothingEnabled = false;
  context.drawImage(world_sprites.watermill_house, foot_x - Math.round(w / 2), foot_y - h + 16, w, h);

  // Turning waterwheel on the west side dipping into the river
  draw_waterwheel(context, house.wheel_x, house.wheel_y, world_time);

  // Chimney smoke wisps
  const chimney_x = foot_x + 48;
  const chimney_y = foot_y - h + 22;
  for (let i = 0; i < 3; i += 1) {
    const t = (world_time * 0.45 + i * 0.33) % 1;
    const sx = chimney_x + Math.sin(world_time * 2 + i * 2) * 6 + t * 14;
    const sy = chimney_y - t * 32;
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

  if (item.kind === "table") {
    // Small glowing candle + loaf of bread on top of the table
    context.fillStyle = "#c98b49";
    context.fillRect(foot_x - 10, foot_y - 36, 14, 7);
    context.fillStyle = "#f2e7d0";
    context.fillRect(foot_x + 10, foot_y - 40, 4, 9);
    context.fillStyle = "#ffcb57";
    context.fillRect(foot_x + 11, foot_y - 44, 2, 4);
  }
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
    draw_tile_map(context, active_map, sprites.world, state.world_time ?? 0);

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
