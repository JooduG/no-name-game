import idle_back_url from "./idle_back.png";
import idle_url from "./idle.png";
import spin_0_url from "./spin_0.png";
import spin_1_url from "./spin_1.png";
import spin_2_url from "./spin_2.png";
import spin_3_url from "./spin_3.png";
import swing_0_url from "./swing_0.png";
import swing_1_url from "./swing_1.png";
import swing_2_url from "./swing_2.png";
import swing_3_url from "./swing_3.png";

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
    spin: [spin_0_url, spin_1_url, spin_2_url, spin_3_url],
  },
  abilities: [{ id: "swing", damage: 1, cooldown: 0.18, reach: 68 }],
};
