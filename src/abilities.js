export const SWING_DURATION = 0.45;
export const SWING_ACTIVE_START = 0.16;
export const SWING_ACTIVE_END = 0.3;
export const SWING_HALF_ARC = (7 * Math.PI) / 36;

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

export function check_swing_hit(state) {
  const { player, swing, dummy } = state;
  if (!is_swing_active(swing) || swing.has_hit || dummy.hp === 0) return;

  const ability = get_ability(player.def, "swing");
  if (!ability) return;

  if (!is_in_swing_arc(player, swing, dummy, ability.reach)) return;

  swing.has_hit = true;
  dummy.hp = Math.max(0, dummy.hp - ability.damage);
  dummy.hit_count += 1;
  dummy.flash_timer = dummy.def.hit_flash;
  if (dummy.hp === 0) {
    dummy.respawn_timer = dummy.def.respawn_delay;
  }
}
