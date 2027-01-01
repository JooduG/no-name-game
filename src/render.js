import { get_spin_frame } from "./characters/cowen/cowen.js";
import { get_volley_angles } from "./characters/julien/julien.js";
import { BASE_RIG, RIG_OUTFITS, RIG_SHARED_SPRITES, compute_rig_pose } from "./characters/rig/rig.js";
import { get_ability, get_active_window, half_arc_radians } from "./combat.js";
import { is_muted } from "./sound.js";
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

async function load_character_sprites(character) {
  const loaded = {};
  const entries = Object.entries(character.sprites);
  await Promise.all(
    entries.map(async ([key, value]) => {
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
  if (character.rig) {
    loaded.flashes = {};
    for (const [key, img] of Object.entries(loaded)) {
      if (img instanceof HTMLImageElement) {
        loaded.flashes[key] = make_white_silhouette(img);
      }
    }
    if (character.rig.tunic && loaded[character.rig.tunic.sprite]) {
      loaded.tunic_variants = character.rig.tunic.variants.map((variant) =>
        variant.color ? make_tinted_canvas(loaded[character.rig.tunic.sprite], variant.color) : null,
      );
    }
  }
  return loaded;
}

async function load_rig_sprites() {
  const loaded = {};
  await Promise.all(
    Object.entries(RIG_SHARED_SPRITES).map(async ([key, url]) => {
      loaded[key] = await load_image(url);
    }),
  );
  loaded.flashes = {};
  for (const [key, img] of Object.entries(loaded)) {
    if (img instanceof HTMLImageElement) {
      loaded.flashes[key] = make_white_silhouette(img);
    }
  }
  loaded.tunic_variants = BASE_RIG.tunic.variants.map((variant) => (variant.color ? make_tinted_canvas(loaded[BASE_RIG.tunic.sprite], variant.color) : null));
  return loaded;
}

export async function load_game_sprites(heroes, dummy, slime) {
  const hero_list = Array.isArray(heroes) ? heroes : [heroes];
  const [hero_entries, dummy_idle, slime_sprites, rig_sprites, floor, wall] = await Promise.all([
    Promise.all(hero_list.map(async (hero) => [hero.id, await load_character_sprites(hero)])),
    load_image(dummy.sprites.idle),
    slime ? load_character_sprites(slime) : Promise.resolve(null),
    load_rig_sprites(),
    load_image(FLOOR_TILE),
    load_image(WALL_TILE),
  ]);
  return {
    characters: Object.fromEntries(hero_entries),
    dummy: dummy_idle,
    dummy_flash: make_white_silhouette(dummy_idle),
    slime: slime_sprites,
    rig: rig_sprites,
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

export function get_player_sprite(player, swing, charge, swing_ability, hero_sprites) {
  if (hero_sprites.draw && hero_sprites.release) {
    if (charge.phase === "charging") {
      return player.is_facing_up && hero_sprites.draw_back ? hero_sprites.draw_back : hero_sprites.draw;
    }
    if (charge.phase === "active" || charge.phase === "recovery") return hero_sprites.release;
    if (swing.phase === "swinging") {
      if (swing.elapsed < swing_ability.windup.duration) {
        return player.is_facing_up && hero_sprites.draw_back ? hero_sprites.draw_back : hero_sprites.draw;
      }
      return hero_sprites.release;
    }
  } else {
    if (charge.phase === "charging") {
      return hero_sprites.swing[0];
    }
    if (swing.phase === "swinging") {
      const { start: active_start, end: active_end } = get_active_window(swing_ability);
      const active_mid = (active_start + active_end) / 2;
      if (swing.elapsed < active_start) return hero_sprites.swing[0];
      if (swing.elapsed < active_mid) return hero_sprites.swing[1];
      if (swing.elapsed < active_end) return hero_sprites.swing[2];
      return hero_sprites.swing[3];
    }
  }

  if (player.hurt_timer > 0 && hero_sprites.hurt) {
    return hero_sprites.hurt;
  }

  const idle_frame = player.is_facing_up ? hero_sprites.idle_back : hero_sprites.idle;
  if (player.is_moving) {
    const walk_frames = player.is_facing_up ? hero_sprites.walk_back : hero_sprites.walk;
    if (walk_frames?.length >= 2) {
      const sequence = [walk_frames[0], idle_frame, walk_frames[1], idle_frame];
      const interval = (player.def.walk_cycle_duration ?? 0.6) / sequence.length;
      return sequence[Math.floor(player.walk_time / interval) % sequence.length];
    }
  }

  return idle_frame;
}

function draw_rig_player(context, player, swing, charge, rig_state, sprites, options = {}) {
  const foot_x = Math.round(player.x);
  const foot_y = Math.round(player.y * PROJECTION_Y);
  const rig = player.def.rig ?? BASE_RIG;
  const rig_sprites = sprites.rig ?? sprites.characters[player.def.id];
  const is_ghost = Boolean(options.is_ghost);
  const outfit_id = is_ghost ? null : (player.def.rig_loadout?.outfit ?? null);
  const outfit = outfit_id ? RIG_OUTFITS[outfit_id] : null;
  const weapon_id = player.def.rig_loadout?.weapon ?? rig_state?.weapon ?? "none";
  const active_weapon = rig.weapons[weapon_id];
  const charge_ability = get_ability(player.def, "charge_attack") ?? active_weapon?.charge_ability ?? null;

  if (!is_ghost) {
    draw_shadow(context, foot_x, foot_y);
    if (active_weapon?.ability?.kind === "slash") {
      draw_slash_sector(context, foot_x, foot_y, swing, active_weapon.ability);
    }
    if (charge_ability?.kind === "spin") {
      draw_spin_ring(context, foot_x, foot_y, charge, charge_ability);
    } else if (charge_ability?.kind === "volley") {
      draw_volley_telegraph(context, foot_x, foot_y, player, charge, charge_ability);
    }
  }

  const pose = compute_rig_pose(player, swing, charge, rig_state);
  const sorted_parts = Object.entries(rig.parts).sort(([, a], [, b]) => a.z_index - b.z_index);
  const use_flash = player.flash_timer > 0;
  const tunic_index = rig_state?.tunic_index ?? 0;
  const tunic_canvas = !is_ghost && !outfit ? (rig_sprites.tunic_variants?.[tunic_index] ?? null) : null;

  context.save();
  context.translate(foot_x, foot_y);
  context.scale(player.facing * (pose.body_scale_x ?? 1), 1);
  if (is_ghost) {
    context.globalAlpha = 0.55;
  } else if (player.invuln_timer > 0 && Math.floor(player.invuln_timer * 14) % 2 === 0) {
    context.globalAlpha = 0.55;
  }
  context.imageSmoothingEnabled = false;

  for (const [part_id, part_def] of sorted_parts) {
    const part_pose = pose.parts[part_id];
    const sprite_key = outfit?.layers?.[part_id] ?? part_def.sprite;
    const part_img = use_flash ? (rig_sprites.flashes?.[sprite_key] ?? rig_sprites[sprite_key]) : rig_sprites[sprite_key];
    if (!part_img || !part_pose) continue;

    context.save();
    context.translate(Math.round(part_pose.x), Math.round(part_pose.y));
    context.rotate(part_pose.angle);
    context.drawImage(part_img, -part_def.pivot.x, -part_def.pivot.y);

    if (!outfit && part_id === rig.tunic?.attach_to && tunic_canvas) {
      const draw_tunic = use_flash ? (rig_sprites.flashes?.[rig.tunic.sprite] ?? tunic_canvas) : tunic_canvas;
      context.drawImage(draw_tunic, -part_def.pivot.x, -part_def.pivot.y);
    }

    if (part_id === active_weapon?.attach_to && pose.weapon) {
      const weapon_img = use_flash ? (rig_sprites.flashes?.[pose.weapon.sprite] ?? rig_sprites[pose.weapon.sprite]) : rig_sprites[pose.weapon.sprite];
      if (weapon_img) {
        context.save();
        context.translate(pose.weapon.hand_offset.x, pose.weapon.hand_offset.y);
        context.rotate(pose.weapon.angle);
        context.drawImage(weapon_img, -pose.weapon.grip.x, -pose.weapon.grip.y);
        context.restore();
      }
    }

    context.restore();
  }

  context.restore();
}

function draw_player(context, player, swing, charge, sprites, rig_state, use_rig_for_heroes = true, ghost_overlay = false) {
  if (player.def.rig) {
    draw_rig_player(context, player, swing, charge, rig_state, sprites);
    return;
  }
  if (player.def.rig_loadout && !ghost_overlay && use_rig_for_heroes !== false) {
    draw_rig_player(context, player, swing, charge, rig_state, sprites);
    return;
  }
  const foot_x = Math.round(player.x);
  const foot_y = Math.round(player.y * PROJECTION_Y);
  const is_busy = swing.phase === "swinging" || charge.phase === "charging" || charge.phase === "active" || charge.phase === "recovery";
  const idle_bob = !player.is_moving && !is_busy ? Math.round(Math.sin(player.idle_time * 3.2) * 1.5) : 0;
  const bob = idle_bob;
  const swing_ability = get_ability(player.def, "basic_attack");
  const charge_ability = get_ability(player.def, "charge_attack");
  const hero_sprites = sprites.characters[player.def.id];

  draw_shadow(context, foot_x, foot_y);
  if (swing_ability?.kind === "slash") {
    draw_slash_sector(context, foot_x, foot_y, swing, swing_ability);
  }
  if (charge_ability?.kind === "spin") {
    draw_spin_ring(context, foot_x, foot_y, charge, charge_ability);
  } else if (charge_ability?.kind === "volley") {
    draw_volley_telegraph(context, foot_x, foot_y, player, charge, charge_ability);
  }
  context.imageSmoothingEnabled = false;

  let player_sprite;
  let facing = player.facing;
  if ((charge.phase === "active" || charge.phase === "recovery") && hero_sprites.spin) {
    player_sprite = hero_sprites.spin[get_spin_frame(charge, hero_sprites.spin.length, charge_ability)];
    facing = 1;
  } else {
    player_sprite = get_player_sprite(player, swing, charge, swing_ability, hero_sprites);
  }
  const scale = player.def.scale;
  const player_width = player_sprite.width * scale;
  const player_height = player_sprite.height * scale;
  const draw_x = -Math.round(player_width * player.def.anchor.x);
  const draw_y = -Math.round(player_height * player.def.anchor.y);
  context.save();
  context.translate(foot_x, foot_y - bob);
  context.scale(facing, 1);
  if (player.invuln_timer > 0 && Math.floor(player.invuln_timer * 14) % 2 === 0) {
    context.globalAlpha = 0.55;
  }
  context.imageSmoothingEnabled = false;
  const draw_sprite = player.flash_timer > 0 && player_sprite === hero_sprites.hurt && hero_sprites.hurt_flash ? hero_sprites.hurt_flash : player_sprite;
  context.drawImage(draw_sprite, draw_x, draw_y, player_width, player_height);
  context.restore();
  if (ghost_overlay && player.def.rig_loadout) {
    draw_rig_player(context, player, swing, charge, rig_state, sprites, { is_ghost: true });
  }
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
  let hud_text = `Wave: ${wave}  |  Hits: ${state.dummy.hit_count}  |  Hero: ${state.player.def.name} [Tab]  |  ${is_muted() ? "Muted" : "Sound"} [M]`;
  if (state.player.def.rig) {
    const weapon_name = state.player.def.rig.weapons[state.rig?.weapon]?.name ?? "Unarmed";
    const tunic_name = state.player.def.rig.tunic?.variants[state.rig?.tunic_index ?? 0]?.name ?? "Bare";
    hud_text += `  |  Weapon: ${weapon_name} [1/2/3]  |  Tunic: ${tunic_name} [T]`;
  } else if (state.player.def.rig_loadout) {
    hud_text += `  |  Render: ${state.use_rig_for_heroes ? "Rig" : "Frames"} [R]  |  Ghost: ${state.ghost_overlay ? "On" : "Off"} [G]`;
  }
  context.fillText(hud_text, text_x, 26);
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
  const entities = [
    { y: state.dummy.y, draw: () => draw_dummy(context, state.dummy, sprites) },
    {
      y: state.player.y,
      draw: () => draw_player(context, state.player, state.swing, state.charge, sprites, state.rig, state.use_rig_for_heroes, state.ghost_overlay),
    },
  ];
  if (state.slime && state.slime_enabled !== false) {
    entities.push({ y: state.slime.y, draw: () => draw_slime(context, state.slime, sprites) });
  }
  entities.sort((a, b) => a.y - b.y);
  for (const entity of entities) {
    entity.draw();
  }

  draw_projectiles(context, state.projectiles);

  context.restore();

  draw_hud(context, state);
}
