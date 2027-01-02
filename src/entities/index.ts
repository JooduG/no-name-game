import { DUMMY, type DummyDef } from "./dummy/dummy.ts";
import { MANNEQUIN, type CharacterDef } from "./character/character.ts";
import { SLIME, type SlimeDefinition } from "./slime/slime.ts";

export { DUMMY, MANNEQUIN, SLIME };
type AnyEntityDefinition = CharacterDef | DummyDef | SlimeDefinition;
export const CHARACTERS: AnyEntityDefinition[] = [MANNEQUIN, DUMMY, SLIME];
