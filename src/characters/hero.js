export const HERO = {
  id: "hero",
  name: "Hero",
  hp: 10,
  speed: 240,
  radius: { x: 16, y: 12 },
  palette: {
    o: "#181a24", // outline
    h: "#593a24", // hair
    s: "#f2c9a0", // skin
    r: "#d69b72", // skin shade
    b: "#3b6ea8", // tunic
    d: "#264973", // tunic shade
    l: "#6b4428", // leather / boots
    g: "#e6bf55", // gold hilt / buckle
    w: "#eef4fa", // blade light
    m: "#9fb0c2", // blade steel
    c: "#d93b48", // red scarf
    p: "#f08ca0", // pink cheek blush
  },
  sprites: {
    // Low-drag idle: oversized cute head, both hands low at hip, heavy blade trailing back near ground
    idle: [
      "......oo........",
      "....oohhooo.....",
      "...ohhhhhhho....",
      "...ohhhhhhho....",
      "...ohsoshsho....",
      "...ososhsoso....",
      "...ospssspso....",
      "....occcccoo....",
      "...occbbbco.....",
      "..oocbbbbgo.....",
      "wm.osbbblso.....",
      "wwmo.odslgo.....",
      ".wmwo.ollo......",
      "..wmwo.oo.......",
      "..owwoll.llo....",
      "...oo.oo..oo....",
    ],
    // Wind-up: twisted back, knees bent, heavy blade held low and horizontal behind
    swing_0: [
      "......oo........",
      "....oohhooo.....",
      "...ohhhhhhho....",
      "...ohhhhhhho....",
      "...ososhsoso....",
      "...ososhsoso....",
      "...ospssspso....",
      "....occcccoo....",
      "cccccbbbbco.....",
      "....ocbbbgso....",
      "wwwwggsslsgo....",
      "mmmmggodddo.....",
      "oooo.oo..oo.....",
      "....ollo.llo....",
      "....ollo.llo....",
      "....oooo.ooo....",
    ],
    // Mid-sweep: waist-height horizontal momentum sweep, scarf flying back, wide planted feet
    swing_1: [
      "......oo........",
      "....oohhooo.....",
      "...ohhhhhhho....",
      "...ohhhhhhho....",
      "...ososhsoso....",
      "...ososhsoso....",
      "...ospssspso....",
      "..ccocccccoo....",
      "ccc.ocbbbbco....",
      "....osbsslggggoo",
      "....odbbbswwwwwo",
      ".....odddommmmwo",
      "....oo...ooooooo",
      "...ollo...llo...",
      "...ollo...llo...",
      "...oooo...ooo...",
    ],
    // Follow-through: blade low on forward side near ground, body leaning into momentum
    swing_2: [
      "......oo........",
      "....oohhooo.....",
      "...ohhhhhhho....",
      "...ohhhhhhho....",
      "...ososhsoso....",
      "...ososhsoso....",
      "...ospssspso....",
      "....occcccoo....",
      "...occbbbco.....",
      "....ocbbbso.....",
      "....odsslggo....",
      "....odddosggwm..",
      "...oo..oo.owwmo.",
      "..ollo.llo.owwmo",
      "..ollo.llo..owwo",
      "..oooo.ooo...ooo",
    ],
    // 12x14 heavy steel horizontal sweep crescent
    slash: [
      "..www.......",
      ".wwwww......",
      "..mmwww.....",
      "...mmwww....",
      "....mmwww...",
      ".....mmwwww.",
      ".....mmmwwww",
      ".....mmmwwww",
      ".....mmwwww.",
      "....mmwww...",
      "...mmwww....",
      "..mmwww.....",
      ".wwwww......",
      "..www.......",
    ],
  },
  abilities: [{ id: "swing", damage: 1, cooldown: 0.18, reach: 68 }],
};
