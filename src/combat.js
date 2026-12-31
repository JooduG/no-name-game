export function get_ability(character, id) {
  return character.abilities?.find((entry) => entry.id === id);
}

export function get_ability_duration(ability) {
  return ability.duration ?? (ability.windup?.duration ?? 0) + (ability.active?.duration ?? 0) + (ability.recovery?.duration ?? 0);
}

export function get_active_window(ability) {
  const start = ability.windup?.duration ?? 0;
  return { start, end: start + (ability.active?.duration ?? 0) };
}

export function apply_hit(target, damage) {
  target.hp = Math.max(0, target.hp - damage);
  target.hit_count += 1;
  target.flash_timer = target.def.hit_flash ?? 0;
  if (target.def.hurt_duration) {
    target.hurt_timer = target.def.hurt_duration;
  }
  if (target.hp === 0 && target.def.respawn_delay) {
    target.respawn_timer = target.def.respawn_delay;
  }
}

export function half_arc_radians(arc_degrees) {
  return (arc_degrees * Math.PI) / 360;
}

export function is_in_arc(origin, aim_angle, target, radius, half_arc) {
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  const distance = Math.hypot(dx, dy);
  if (distance > radius) return false;
  if (distance === 0) return true;

  const angle_to_target = Math.atan2(dy, dx);
  const delta = Math.abs(Math.atan2(Math.sin(angle_to_target - aim_angle), Math.cos(angle_to_target - aim_angle)));
  return delta <= half_arc;
}
