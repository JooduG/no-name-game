import { describe, expect, it } from "vite-plus/test";
import { CHARACTERS, DUMMY, MANNEQUIN } from "./index.ts";

describe("sprites and definitions", () => {
  it("registers character definitions with required fields, scale, anchor, and valid sprites", () => {
    expect(CHARACTERS.length).toBeGreaterThanOrEqual(2);
    expect(MANNEQUIN.scale).toBe(1);
    expect(DUMMY.scale).toBe(1);
    for (const character of CHARACTERS) {
      expect(typeof character.id).toBe("string");
      expect(typeof character.name).toBe("string");
      expect(character.hp).toBeGreaterThan(0);
      expect(character.scale).toBeGreaterThan(0);
      expect(character.anchor.x).toBeGreaterThanOrEqual(0);
      expect(character.anchor.x).toBeLessThanOrEqual(1);
      expect(character.anchor.y).toBeGreaterThanOrEqual(0);
      expect(character.anchor.y).toBeLessThanOrEqual(1);
      expect(character.sprites).toBeTypeOf("object");
      for (const entry of Object.values(character.sprites)) {
        if (Array.isArray(entry)) {
          for (const item of entry) {
            expect(typeof item).toBe("string");
            expect(item.length).toBeGreaterThan(0);
          }
        } else {
          expect(typeof entry).toBe("string");
          expect(entry.length).toBeGreaterThan(0);
        }
      }
    }
  });
});
