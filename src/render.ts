import { BASE_RIG, compute_rig_pose } from "./entities/character/character.ts";
import { get_weapon } from "./entities/weapons/index.ts";
import type { ChargeState, DummyState, GameState, PlayerState, RigState, SlimeState, SwingState } from "./game-state.ts";
import { draw_projectiles, draw_slash_sector, draw_slime_telegraph, draw_spin_ring, draw_volley_telegraph } from "./render-combat.ts";
import { tint_canvas_silhouette, type GameSprites } from "./render-sprites.ts";
import { get_house_surface } from "./world/house-maker.ts";
import { get_house_row_slices, is_behind_house_roof, type HouseDefinition } from "./world/houses.ts";
import { get_map } from "./world/maps.ts";
import { draw_furniture_item, draw_house_slice } from "./world/render-buildings.ts";
import { draw_tree } from "./world/render-scatter.ts";
import { draw_tile_map } from "./world/render-world.ts";
import { PROJECTION_Y, TILE_SIZE, type Camera } from "./world/world.ts";

const SHADOW_RADIUS_X = 24;
const SHADOW_RADIUS_Y = 8;
const SHADOW_COLOR = "rgba(10, 12, 16, 0.42)";

const RIG_BUFFER_SIZE = 144;
const RIG_ORIGIN_X = 72;
const RIG_ORIGIN_Y = 108;
let rig_buffer: HTMLCanvasElement | null = null;
let silhouette_mask_buffer: HTMLCanvasElement | null = null;

function get_rig_buffer(): HTMLCanvasElement {
  if (!rig_buffer) {
    rig_buffer = document.createElement("canvas");
    rig_buffer.width = RIG_BUFFER_SIZE;
    rig_buffer.height = RIG_BUFFER_SIZE;
  }
  return rig_buffer;
}

function get_silhouette_mask_buffer(): HTMLCanvasElement {
  if (!silhouette_mask_buffer) {
    silhouette_mask_buffer = document.createElement("canvas");
    silhouette_mask_buffer.width = RIG_BUFFER_SIZE;
    silhouette_mask_buffer.height = RIG_BUFFER_SIZE;
  }
  return silhouette_mask_buffer;
}

function draw_player_roof_silhouette(
  context: CanvasRenderingContext2D,
  player: PlayerState,
  occluding_houses: readonly HouseDefinition[],
  tile_h: number,
): void {
  const buffer = get_rig_buffer();
  const bctx = buffer.getContext("2d");
  if (!bctx) return;

  const foot_x = Math.round(player.x);
  const foot_y = Math.round(player.y * PROJECTION_Y);
  const buf_left = foot_x - RIG_ORIGIN_X;
  const buf_top = foot_y - RIG_ORIGIN_Y;

  // Include a grounded foot marker so the player sees where their feet meet the back wall
  bctx.fillStyle = "#161a24";
  bctx.fillRect(RIG_ORIGIN_X - 10, RIG_ORIGIN_Y - 2, 20, 4);

  tint_canvas_silhouette(buffer, "#161a24");

  if (occluding_houses.length === 1) {
    const surface = get_house_surface(occluding_houses[0], tile_h);
    const { dims } = surface;
    bctx.globalCompositeOperation = "destination-in";
    bctx.drawImage(surface.canvas, 0, 0, dims.canvas_w, dims.roof_h, dims.draw_x - buf_left, dims.draw_y - buf_top, dims.canvas_w, dims.roof_h);
    bctx.globalCompositeOperation = "source-over";
  } else {
    const mask = get_silhouette_mask_buffer();
    const mctx = mask.getContext("2d");
    if (!mctx) return;
    mctx.clearRect(0, 0, RIG_BUFFER_SIZE, RIG_BUFFER_SIZE);
    for (const house of occluding_houses) {
      const surface = get_house_surface(house, tile_h);
      const { dims } = surface;
      mctx.drawImage(surface.canvas, 0, 0, dims.canvas_w, dims.roof_h, dims.draw_x - buf_left, dims.draw_y - buf_top, dims.canvas_w, dims.roof_h);
    }
    bctx.globalCompositeOperation = "destination-in";
    bctx.drawImage(mask, 0, 0);
    bctx.globalCompositeOperation = "source-over";
  }

  context.imageSmoothingEnabled = false;
  for (const house of occluding_houses) {
    context.fillStyle = "rgba(22, 26, 36, 0.28)";
    context.fillRect(house.col * TILE_SIZE, house.row * tile_h, house.width_tiles * TILE_SIZE, 2);
  }
  context.globalAlpha = 0.6;
  context.drawImage(buffer, buf_left, buf_top);
  context.globalAlpha = 1;
}

function draw_shadow(context: CanvasRenderingContext2D, foot_x: number, foot_y: number): void {
  context.fillStyle = SHADOW_COLOR;
  context.beginPath();
  context.ellipse(foot_x, foot_y, SHADOW_RADIUS_X, SHADOW_RADIUS_Y, 0, 0, Math.PI * 2);
  context.fill();
}

function draw_dummy(context: CanvasRenderingContext2D, dummy: DummyState, sprites: GameSprites): void {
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

function draw_player(
  context: CanvasRenderingContext2D,
  player: PlayerState,
  swing: SwingState,
  charge: ChargeState,
  sprites: GameSprites,
  rig_state: RigState,
): void {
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
  const sorted_parts = (Object.entries(rig.parts) as Array<[keyof typeof rig.parts, (typeof rig.parts)[keyof typeof rig.parts]]>).sort(
    ([, a], [, b]) => a.z_index - b.z_index,
  );
  const use_flash = player.flash_timer > 0;
  const tunic_index = rig_state?.tunic_index ?? 0;
  const tunic_canvas = rig_sprites.tunic_variants?.[tunic_index] ?? null;

  const buffer = get_rig_buffer();
  const bctx = buffer.getContext("2d");
  if (!bctx) return;
  bctx.clearRect(0, 0, RIG_BUFFER_SIZE, RIG_BUFFER_SIZE);
  bctx.save();
  bctx.translate(RIG_ORIGIN_X, RIG_ORIGIN_Y);
  bctx.scale(player.facing * (pose.body_scale_x ?? 1), 1);
  bctx.imageSmoothingEnabled = false;

  for (const [part_id, part_def] of sorted_parts) {
    const part_pose = pose.parts[part_id];
    const base_img = rig_sprites[part_def.sprite];
    const part_img = use_flash ? (rig_sprites.flashes[part_def.sprite] ?? base_img) : base_img;
    if (!(part_img instanceof HTMLImageElement || part_img instanceof HTMLCanvasElement) || !part_pose) continue;

    bctx.save();
    bctx.translate(part_pose.x, part_pose.y);
    bctx.rotate(part_pose.angle);
    bctx.drawImage(part_img, -part_def.pivot.x, -part_def.pivot.y);

    if (part_id === rig.tunic?.attach_to && tunic_canvas) {
      const draw_tunic = use_flash ? (rig_sprites.flashes[rig.tunic.sprite] ?? tunic_canvas) : tunic_canvas;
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

function draw_slime(context: CanvasRenderingContext2D, slime: SlimeState, sprites: GameSprites): void {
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

  let sprite: HTMLImageElement | HTMLCanvasElement;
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

function draw_heart(context: CanvasRenderingContext2D, x: number, y: number, fill_hp: number): void {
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

function draw_hud(context: CanvasRenderingContext2D, state: GameState): void {
  const total_hearts = Math.ceil(state.player.max_hp / 2);
  const text_x = 16 + total_hearts * 20 + 14;
  const wave = (state.slime?.level ?? 0) + 1;
  const hud_text = `Wave: ${wave}  |  Hits: ${state.dummy.hit_count}`;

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

export function render_game(context: CanvasRenderingContext2D, state: GameState, sprites: GameSprites | null, camera: Camera): void {
  context.clearRect(0, 0, camera.viewport_width, camera.viewport_height);
  context.fillStyle = "#14171f";
  context.fillRect(0, 0, camera.viewport_width, camera.viewport_height);

  if (!sprites) return;

  context.save();
  context.translate(Math.round(camera.viewport_width / 2), Math.round(camera.viewport_height / 2));
  context.scale(camera.zoom, camera.zoom);
  context.translate(-Math.round(camera.x), -Math.round(camera.y));

  const active_map = get_map(state.map_id);
  if (active_map && sprites.world) {
    draw_tile_map(context, active_map, sprites.world, state.world_time ?? 0, state.player, camera);

    const entities: Array<{ y: number; draw: () => void }> = [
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

    const tile_h = Math.round(TILE_SIZE * PROJECTION_Y);
    for (const house of active_map.houses) {
      for (const slice of get_house_row_slices(house, tile_h)) {
        entities.push({
          y: slice.sort_y,
          draw: () => draw_house_slice(context, house, slice, tile_h),
        });
      }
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

    const occluding_houses = active_map.houses.filter((house) => is_behind_house_roof(house, state.player, tile_h));
    if (occluding_houses.length > 0) {
      draw_player_roof_silhouette(context, state.player, occluding_houses, tile_h);
    }
  }

  draw_projectiles(context, state.projectiles);

  context.restore();

  draw_hud(context, state);
}
