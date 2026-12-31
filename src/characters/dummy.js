export const DUMMY = {
  id: "dummy",
  name: "Target Dummy",
  hp: 4,
  scale: 4,
  anchor: { x: 0.5, y: 15 / 16 },
  hit_flash: 0.14,
  respawn_delay: 1.2,
  palette: {
    o: "#181a24", // outline
    t: "#d9b978", // straw light
    y: "#b38e4c", // straw shade
    w: "#8a5d3b", // wood light
    u: "#5c3b24", // wood dark
    r: "#c94040", // target mark
  },
  sprites: {
    // 16x16 upright wooden post + straw torso + red target cross
    idle: [
      "......oooo......",
      ".....otttto.....",
      ".....otyyto.....",
      ".....oyyyyo.....",
      "......oooo......",
      "..oooooooooooo..",
      ".owwttttttttwwo.",
      ".ouuttrrrtttuuo.",
      "..oootttrtttoo..",
      "....otrrrrto....",
      "....oyyryyyo....",
      ".....owwuuo.....",
      ".....owwuuo.....",
      "....oowwuuoo....",
      "...owwwuuuuwo...",
      "...oooooooooo...",
    ],
    // 16x16 broken/fallen post + scattered straw during respawn delay
    broken: [
      "................",
      "................",
      "................",
      "................",
      "................",
      "................",
      "................",
      "................",
      "................",
      ".....ooo........",
      "....owuuo...oo..",
      "....owwuo..otyo.",
      "...oowwuuo.oyyo.",
      "..owwwuuuuo.oo..",
      ".ootyyyyyoo.ooo.",
      "..oooooooo..ooo.",
    ],
  },
};
