import idle_url from "./idle.png";

export interface DummyDefinition {
  id: string;
  name: string;
  hp: number;
  scale: number;
  anchor: { x: number; y: number };
  hit_flash: number;
  respawn_delay: number;
  sprites: { idle: string };
}

export const DUMMY: DummyDefinition = {
  id: "dummy",
  name: "Target Dummy",
  hp: 4,
  scale: 1,
  anchor: { x: 0.5, y: 61 / 64 },
  hit_flash: 0.14,
  respawn_delay: 1.2,
  sprites: { idle: idle_url },
};
