import idle_back_url from "../assets/sprites/hero/idle_back.png";
import idle_url from "../assets/sprites/hero/idle.png";
import swing_0_url from "../assets/sprites/hero/swing_0.png";
import swing_1_url from "../assets/sprites/hero/swing_1.png";
import swing_2_url from "../assets/sprites/hero/swing_2.png";
import swing_3_url from "../assets/sprites/hero/swing_3.png";

export const HERO = {
  id: "hero",
  name: "Hero",
  hp: 10,
  speed: 240,
  scale: 1,
  anchor: { x: 0.5, y: 61 / 64 },
  radius: { x: 16, y: 12 },
  sprites: {
    idle: idle_url,
    idle_back: idle_back_url,
    swing_0: swing_0_url,
    swing_1: swing_1_url,
    swing_2: swing_2_url,
    swing_3: swing_3_url,
  },
  swing_trails: [
    null,
    { guard: { x: 41, y: 26 }, tip: { x: 52, y: 3 }, bulge: { x: 9, y: 4 } },
    { guard: { x: 29, y: 43 }, tip: { x: 7, y: 61 }, bulge: { x: -6, y: -7 } },
    { guard: { x: 26, y: 47 }, tip: { x: 6, y: 59 }, bulge: { x: -3, y: -9 } },
  ],
  abilities: [{ id: "swing", damage: 1, cooldown: 0.18, reach: 68 }],
};
