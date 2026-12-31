export const SWING_DURATION = 0.45;
export const SWING_ACTIVE_START = 0.16;
export const SWING_ACTIVE_END = 0.3;
export const SWING_HALF_ARC = (7 * Math.PI) / 36;

export const CHARGE_HOLD_THRESHOLD = 0.25;
export const CHARGE_MIN_RADIUS = 40;
export const CHARGE_MAX_RADIUS = 120;
export const CHARGE_GROW_DURATION = 0.8;
export const CHARGE_MOVE_SPEED_SCALE = 0.5;
export const CHARGE_COOLDOWN = 0.6;
export const CHARGE_DAMAGE = 1;
export const CHARGE_RELEASE_DURATION = 0.35;
export const CHARGE_RELEASE_FLIP_INTERVAL = 0.07;
export const CHARGE_RELEASE_EXPAND_SCALE = 1.15;
export const CHARGE_RELEASE_MOVE_SPEED_SCALE = 0.25;

export function get_ability(character, id) {
  return character.abilities?.find((entry) => entry.id === id);
}

export function is_swing_active(swing) {
  return swing.phase === "swinging" && swing.elapsed >= SWING_ACTIVE_START && swing.elapsed < SWING_ACTIVE_END;
}

export function is_in_swing_arc(player, swing, target, reach) {
  const dx = target.x - player.x;
  const dy = target.y - player.y;
  const distance = Math.hypot(dx, dy);
  if (distance > reach) return false;
  if (distance === 0) return true;

  const angle_to_target = Math.atan2(dy, dx);
  const delta = Math.abs(Math.atan2(Math.sin(angle_to_target - swing.aim_angle), Math.cos(angle_to_target - swing.aim_angle)));
  return delta <= SWING_HALF_ARC;
}

function apply_hit(target, damage) {
  target.hp = Math.max(0, target.hp - damage);
  target.hit_count += 1;
  target.flash_timer = target.def.hit_flash;
  if (target.hp === 0) {
    target.respawn_timer = target.def.respawn_delay;
  }
}

export function compute_charge_radius(charge_elapsed) {
  const t = Math.min(Math.max(charge_elapsed / CHARGE_GROW_DURATION, 0), 1);
  return CHARGE_MIN_RADIUS + (CHARGE_MAX_RADIUS - CHARGE_MIN_RADIUS) * t;
}

export function get_charge_release_pose(charge) {
  const step = Math.floor(charge.release_elapsed / CHARGE_RELEASE_FLIP_INTERVAL);
  const facing = step % 2 === 0 ? charge.release_base_facing : -charge.release_base_facing;
  const is_follow_through = charge.release_elapsed >= CHARGE_RELEASE_DURATION - CHARGE_RELEASE_FLIP_INTERVAL;
  const frame = is_follow_through ? 3 : step % 2 === 0 ? 1 : 2;
  return { frame, facing };
}

export function fire_charge_attack(state, radius) {
  const { player, dummy } = state;
  if (dummy.hp === 0) return false;
  if (Math.hypot(dummy.x - player.x, dummy.y - player.y) > radius) return false;
  apply_hit(dummy, CHARGE_DAMAGE);
  return true;
}

export function check_swing_hit(state) {
  const { player, swing, dummy } = state;
  if (!is_swing_active(swing) || swing.has_hit || dummy.hp === 0) return;

  const ability = get_ability(player.def, "swing");
  if (!ability) return;

  if (!is_in_swing_arc(player, swing, dummy, ability.reach)) return;

  swing.has_hit = true;
  apply_hit(dummy, ability.damage);
}
