import type { SlashAbility, ShotAbility, SpinAbility, VolleyAbility } from "../../combat.ts";
import type { RigWeaponLike } from "../character/character.ts";
import { BOW } from "./bow.ts";
import { GREATSWORD } from "./greatsword.ts";
import { UNARMED } from "./unarmed.ts";

export type WeaponId = "greatsword" | "bow" | "none";

export interface WeaponDefinition extends RigWeaponLike {
  id: WeaponId;
  name: string;
  basic_attack: SlashAbility | ShotAbility | null;
  charge_attack: SpinAbility | VolleyAbility | null;
}

export const WEAPON_LIST: WeaponDefinition[] = [GREATSWORD, BOW, UNARMED];
export const WEAPONS = {
  greatsword: GREATSWORD,
  bow: BOW,
  none: UNARMED,
};
export const DEFAULT_WEAPON_ID: WeaponId = GREATSWORD.id;

export function get_weapon(weapon_id: string | null | undefined): WeaponDefinition {
  if (weapon_id && weapon_id in WEAPONS) {
    return WEAPONS[weapon_id as WeaponId];
  }
  return UNARMED;
}
