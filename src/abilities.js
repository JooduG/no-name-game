export const SWING_DURATION = 0.22;
export const SWING_ACTIVE_START = 0.06;
export const SWING_ACTIVE_END = 0.15;
export const SWING_REACH_MIN = 8;
export const SWING_HALF_HEIGHT = 28;

export function get_ability(character, id) {
  return character.abilities?.find((entry) => entry.id === id);
}

export function is_swing_active(swing) {
  return swing.phase === "swinging" && swing.elapsed >= SWING_ACTIVE_START && swing.elapsed < SWING_ACTIVE_END;
}

export function get_swing_hitbox(player, ability) {
  const reach = ability.reach;
  if (player.facing === 1) {
    return {
      min_x: player.x + SWING_REACH_MIN,
      max_x: player.x + reach,
      min_y: player.y - SWING_HALF_HEIGHT,
      max_y: player.y + SWING_HALF_HEIGHT,
    };
  }
  return {
    min_x: player.x - reach,
    max_x: player.x - SWING_REACH_MIN,
    min_y: player.y - SWING_HALF_HEIGHT,
    max_y: player.y + SWING_HALF_HEIGHT,
  };
}

export function check_swing_hit(state) {
  const { player, swing, dummy } = state;
  if (!is_swing_active(swing) || swing.has_hit || dummy.hp === 0) return;

  const ability = get_ability(player.def, "swing");
  if (!ability) return;

  const hitbox = get_swing_hitbox(player, ability);
  const is_hit = dummy.x >= hitbox.min_x && dummy.x <= hitbox.max_x && dummy.y >= hitbox.min_y && dummy.y <= hitbox.max_y;
  if (!is_hit) return;

  swing.has_hit = true;
  dummy.hp = Math.max(0, dummy.hp - ability.damage);
  dummy.hit_count += 1;
  dummy.flash_timer = dummy.def.hit_flash;
  if (dummy.hp === 0) {
    dummy.respawn_timer = dummy.def.respawn_delay;
  }
}
