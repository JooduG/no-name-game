import idle_url from "../assets/sprites/dummy/idle.png";

export const DUMMY = {
  id: "dummy",
  name: "Target Dummy",
  hp: 4,
  scale: 1,
  anchor: { x: 0.5, y: 61 / 64 },
  hit_flash: 0.14,
  respawn_delay: 1.2,
  sprites: {
    idle: idle_url,
  },
};
