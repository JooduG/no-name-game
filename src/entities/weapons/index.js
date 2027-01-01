import { BOW } from "./bow.js";
import { GREATSWORD } from "./greatsword.js";
import { UNARMED } from "./unarmed.js";

export { BOW, GREATSWORD, UNARMED };
export const WEAPON_LIST = [GREATSWORD, BOW, UNARMED];
export const WEAPONS = Object.fromEntries(WEAPON_LIST.map((weapon) => [weapon.id, weapon]));
export const DEFAULT_WEAPON_ID = GREATSWORD.id;

export function get_weapon(weapon_id) {
  return WEAPONS[weapon_id] ?? UNARMED;
}
