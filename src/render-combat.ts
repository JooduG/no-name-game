import { get_active_window, get_volley_angles, half_arc_radians, type Projectile, type SlashAbility, type SpinAbility, type VolleyAbility } from "./combat.ts";
import { PROJECTION_Y } from "./world/world.ts";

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

function fill_annular_sector(
  context: CanvasRenderingContext2D,
  inner_radius: number,
  outer_radius: number,
  start_angle: number,
  end_angle: number,
  color: string,
): void {
  context.fillStyle = color;
  context.beginPath();
  context.arc(0, 0, outer_radius, start_angle, end_angle);
  context.arc(0, 0, inner_radius, end_angle, start_angle, true);
  context.closePath();
  context.fill();
}

export function draw_slash_sector(
  context: CanvasRenderingContext2D,
  foot_x: number,
  foot_y: number,
  swing: { phase: string; elapsed: number; aim_angle: number },
  ability: SlashAbility | null,
): void {
  if (!ability || swing.phase !== "swinging") return;
  const { start: active_start, end: active_end } = get_active_window(ability);
  const linger_end = active_end + SLASH_LINGER_DURATION;
  if (swing.elapsed < active_start || swing.elapsed >= linger_end) return;

  let shift: number;
  let alpha: number;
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

export function draw_spin_ring(
  context: CanvasRenderingContext2D,
  foot_x: number,
  foot_y: number,
  charge: { phase: string; radius: number; release_elapsed: number; release_radius: number },
  ability: SpinAbility | null,
): void {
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

export function draw_volley_telegraph(
  context: CanvasRenderingContext2D,
  foot_x: number,
  foot_y: number,
  player: { aim_angle: number },
  charge: { phase: string; shot_count: number },
  ability: VolleyAbility | null,
): void {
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

export function draw_projectiles(context: CanvasRenderingContext2D, projectiles: Projectile[]): void {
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

export function draw_slime_telegraph(
  context: CanvasRenderingContext2D,
  foot_x: number,
  foot_y: number,
  slime: { phase_elapsed: number; lunge_aim_angle: number },
): void {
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
