export const SPRITE_SCALE = 4;

// Separate palettes avoid key collisions and let the editor list hero colors directly.
// "." is always transparent.
export const HERO_PALETTE = {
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
};

export const ROOM_PALETTE = {
  a: "#232732", // deep mortar / wall base shadow
  c: "#353b4a", // wall stone dark
  e: "#464e61", // wall stone mid
  f: "#606a80", // wall top rim highlight
  1: "#3c4347", // floor stone seam / crevice
  2: "#4c5559", // floor stone base
  3: "#576166", // floor stone light
  4: "#465249", // subtle moss accent
};

export const SHADOW_PALETTE = {
  o: "rgba(10, 12, 16, 0.42)",
};

export const SHADOW_SPRITE = ["..oooooooo..", ".oooooooooo.", ".oooooooooo.", "..oooooooo.."];

export const HERO_SPRITE = [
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
];

// Wind-up: sword pulled high/back
export const HERO_SWING_0 = [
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
];

// Active strike: leaning forward, sword extended horizontally
export const HERO_SWING_1 = [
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
];

// Follow-through: sword sweeping low/forward
export const HERO_SWING_2 = [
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
];

export const HERO_SWING = [HERO_SWING_0, HERO_SWING_1, HERO_SWING_2];

// 12x14 curved pixel slash crescent (HERO_PALETTE w/m)
export const SLASH_SPRITE = [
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
];

export const DUMMY_PALETTE = {
  o: "#181a24", // outline
  t: "#d9b978", // straw light
  y: "#b38e4c", // straw shade
  w: "#8a5d3b", // wood light
  u: "#5c3b24", // wood dark
  r: "#c94040", // target mark
};

export function make_solid_palette(palette, color) {
  const result = {};
  for (const key of Object.keys(palette)) {
    result[key] = color;
  }
  return result;
}

// 16x16 upright wooden post + straw torso + red target cross
export const DUMMY_SPRITE = [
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
];

// 16x16 broken/fallen post + scattered straw during respawn delay
export const DUMMY_BROKEN_SPRITE = [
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
];

// 16x11 tile (64x44 px at 4x) — muted stone courtyard flagstones
export const FLOOR_TILE = [
  "1111111111111111",
  "1333333213333321",
  "1322222213222221",
  "1222222212224221",
  "1222222212222221",
  "1111111111111111",
  "1332133333332131",
  "1222132222222121",
  "1242122222222121",
  "1222122222222121",
  "1222122222222121",
];

// 16x16 tile (64x64 px at 4x) — stone-brick north wall with top rim and base shadow
export const WALL_TILE = [
  "ffffffffffffffff",
  "eeeeeeeeeeeeeeee",
  "aaaaaaaeeaaaaaaa",
  "eeeeeecaeeeeeeea",
  "eecccecaeeccceca",
  "cccccccaeeeeeeea",
  "aaaaaaaaaaaaaaaa",
  "eeeecaeeeeeecaee",
  "cccecaeccceecaee",
  "cccccaeceeeecaee",
  "aaaaaaaaaaaaaaaa",
  "cccecccaecccecca",
  "cccecccaeceeecca",
  "ccccccccacccccca",
  "aaaaaaaaaaaaaaaa",
  "aaaaaaaaaaaaaaaa",
];

export function bake_sprite(grid, palette) {
  const height = grid.length;
  const width = grid[0].length;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");

  for (let y = 0; y < height; y += 1) {
    const row = grid[y];
    for (let x = 0; x < width; x += 1) {
      const char = row[x];
      if (char === ".") continue;
      const color = palette[char];
      if (!color) continue;
      context.fillStyle = color;
      context.fillRect(x, y, 1, 1);
    }
  }

  return canvas;
}

export function format_sprite_code(grid, name = "HERO_SPRITE") {
  const lines = grid.map((row) => `  "${row}",`);
  return `export const ${name} = [\n${lines.join("\n")}\n];`;
}
