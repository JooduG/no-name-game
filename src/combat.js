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

export function is_slash_active(swing, ability) {
  if (!ability) return false;
  const { start, end } = get_active_window(ability);
  return swing.phase === "swinging" && swing.elapsed >= start && swing.elapsed < end;
}

export function check_slash_hit(state, ability_override = null) {
  const { player, swing, dummy, slime } = state;
  const ability = ability_override ?? get_ability(player.def, "basic_attack");
  if (!ability || !is_slash_active(swing, ability)) return;
  const half_arc = half_arc_radians(ability.arc_degrees);
  if (!swing.hit_targets) swing.hit_targets = new Set();

  if (dummy.hp > 0 && !swing.hit_targets.has(dummy) && is_in_arc(player, swing.aim_angle, dummy, ability.radius, half_arc)) {
    swing.hit_targets.add(dummy);
    swing.has_hit = true;
    apply_hit(dummy, ability.damage);
  }
  if (
    state.slime_enabled !== false &&
    slime &&
    slime.hp > 0 &&
    slime.phase !== "dead" &&
    !swing.hit_targets.has(slime) &&
    is_in_arc(player, swing.aim_angle, slime, ability.radius, half_arc)
  ) {
    swing.hit_targets.add(slime);
    swing.has_hit = true;
    apply_hit(slime, ability.damage);
  }
}

export function get_spin_radius(charge_elapsed, ability) {
  const t = Math.min(Math.max(charge_elapsed / ability.windup.duration, 0), 1);
  return ability.min_radius + (ability.max_radius - ability.min_radius) * t;
}

export function check_spin_hit(state, ability_override = null) {
  const { player, charge, dummy, slime } = state;
  const ability = ability_override ?? get_ability(player.def, "charge_attack");
  if (!ability || charge.phase !== "active") return;
  if (!charge.hit_targets) charge.hit_targets = new Set();

  if (dummy.hp > 0 && !charge.hit_targets.has(dummy) && Math.hypot(dummy.x - player.x, dummy.y - player.y) <= charge.release_radius) {
    charge.hit_targets.add(dummy);
    charge.has_hit = true;
    apply_hit(dummy, ability.damage);
  }
  if (
    state.slime_enabled !== false &&
    slime &&
    slime.hp > 0 &&
    slime.phase !== "dead" &&
    !charge.hit_targets.has(slime) &&
    Math.hypot(slime.x - player.x, slime.y - player.y) <= charge.release_radius
  ) {
    charge.hit_targets.add(slime);
    charge.has_hit = true;
    apply_hit(slime, ability.damage);
  }
}

export function get_volley_shot_count(charge_elapsed, ability) {
  return charge_elapsed >= ability.windup.duration ? ability.max_shots : ability.min_shots;
}

export function get_volley_angles(aim_angle, count, spread_degrees) {
  if (count <= 1) return [aim_angle];
  const half_spread = half_arc_radians(spread_degrees);
  const start = aim_angle - half_spread;
  const step = (half_spread * 2) / (count - 1);
  const angles = [];
  for (let i = 0; i < count; i += 1) {
    angles.push(start + step * i);
  }
  return angles;
}

export function spawn_projectiles(state, aim_angle, count, ability) {
  const angles = get_volley_angles(aim_angle, count, ability.spread_degrees);
  const volley = { hit_targets: new Set() };
  for (const angle of angles) {
    state.projectiles.push({
      x: state.player.x,
      y: state.player.y,
      vx: Math.cos(angle) * ability.projectile.speed,
      vy: Math.sin(angle) * ability.projectile.speed,
      angle,
      speed: ability.projectile.speed,
      distance_traveled: 0,
      max_range: ability.projectile.range,
      damage: ability.damage,
      volley,
    });
  }
}
