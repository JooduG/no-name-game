import { DUMMY, type DummyDef } from "./dummy/dummy.ts";
import { MANNEQUIN, type CharacterDef } from "./character/character.ts";
import { SLIME, type SlimeDef } from "./slime/slime.ts";

export { DUMMY, MANNEQUIN, SLIME };
export type AnyEntityDef = CharacterDef | DummyDef | SlimeDef;
export const CHARACTERS: AnyEntityDef[] = [MANNEQUIN, DUMMY, SLIME];
