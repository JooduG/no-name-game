import { DUMMY, type DummyDefinition } from "./dummy/dummy.ts";
import { MANNEQUIN, type CharacterDefinition } from "./character/character.ts";
import { SLIME, type SlimeDefinition } from "./slime/slime.ts";

export { DUMMY, MANNEQUIN, SLIME };
type AnyEntityDefinition = CharacterDefinition | DummyDefinition | SlimeDefinition;
export const CHARACTERS: AnyEntityDefinition[] = [MANNEQUIN, DUMMY, SLIME];
