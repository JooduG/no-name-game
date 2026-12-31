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
  palette: {
    w: "#eef4fa", // blade light
    m: "#9fb0c2", // blade steel
  },
  sprites: {
    idle: idle_url,
    idle_back: idle_back_url,
    swing_0: swing_0_url,
    swing_1: swing_1_url,
    swing_2: swing_2_url,
    swing_3: swing_3_url,
    // 24x28 heavy steel horizontal sweep crescent
    slash: [
      "...w....................",
      "......ww................",
      "........ww..............",
      "..........mww...........",
      "...........mmww.........",
      ".............mmww.......",
      "..............mmww......",
      "...............mmmww....",
      "................mmmww...",
      ".................mmmww..",
      ".................mmmww..",
      "..................mmwww.",
      "..................mmmww.",
      "..................mmmww.",
      "..................mmmww.",
      "..................mmmww.",
      "..................mmwww.",
      ".................mmmww..",
      ".................mmmww..",
      "................mmmww...",
      "...............mmmww....",
      "..............mmww......",
      ".............mmww.......",
      "...........mmww.........",
      "..........mww...........",
      "........ww..............",
      "......ww................",
      "...w....................",
    ],
  },
  abilities: [{ id: "swing", damage: 1, cooldown: 0.18, reach: 68 }],
};
