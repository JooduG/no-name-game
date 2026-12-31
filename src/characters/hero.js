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
  },
  sprites: {
    idle: [
      "....ooooo.......",
      "...ohhhhho...o..",
      "...ohhhhho..owo.",
      "...osososo..owmo",
      "...orsrsro..owmo",
      "....ooooo...owmo",
      "...obbbbbo..owmo",
      "..oobbbbboo.owmo",
      "..osbbbbboogggo.",
      "..oobdddbosolo..",
      "...ollgllo.ogo..",
      "...obdddbo..o...",
      "...odddddo......",
      "...oo...oo......",
      "..ollo.ollo.....",
      "..oooo.oooo.....",
    ],
    // Wind-up: sword pulled high/back
    swing_0: [
      ".o..ooooo.......",
      "owmohhhhho......",
      "owmohhhhho......",
      "owmosososo......",
      ".ogorsrsro......",
      ".oggooooo.......",
      "..oobbbbbo......",
      "...obbbbboo.....",
      "...obbbbboo.....",
      "...obdddbo......",
      "...ollgllo......",
      "...obdddbo......",
      "...odddddo......",
      "...oo...oo......",
      "..ollo.ollo.....",
      "..oooo.oooo.....",
    ],
    // Active strike: leaning forward, sword extended horizontally
    swing_1: [
      ".....ooooo......",
      "....ohhhhho.....",
      "....ohhhhho.....",
      "....osososo.....",
      "....orsrsro.....",
      ".....ooooo......",
      "....obbbbbo..o..",
      "...oobbbbbooggo.",
      "...osbbbbboswwo.",
      "...oobdddbowmmwo",
      "....ollgllo.ooo.",
      "....obdddbo.....",
      "...odddoddo.....",
      "..oo....oo......",
      "..ollo..ollo....",
      "..oooo..oooo....",
    ],
    // Follow-through: sword sweeping low/forward
    swing_2: [
      "....ooooo.......",
      "...ohhhhho......",
      "...ohhhhho......",
      "...osososo......",
      "...orsrsro......",
      "....ooooo.......",
      "...obbbbbo......",
      "..oobbbbboo.....",
      "..osbbbbboo.....",
      "..oobdddbosgo...",
      "...ollglloogo...",
      "...obdddbo.owo..",
      "...odddddo..owo.",
      "...oo...oo...omo",
      "..ollo.ollo..oo.",
      "..oooo.oooo.....",
    ],
    // 12x14 curved pixel slash crescent
    slash: [
      "...ww.......",
      "..wwww......",
      "...mmww.....",
      "....mmww....",
      ".....mmww...",
      "......mmww..",
      "......mmwww.",
      "......mmwww.",
      "......mmww..",
      ".....mmww...",
      "....mmww....",
      "...mmww.....",
      "..wwww......",
      "...ww.......",
    ],
  },
  abilities: [{ id: "swing", damage: 1, cooldown: 0.14, reach: 68 }],
};
