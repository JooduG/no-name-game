export type WoodColorQuad = readonly [string, string, string, string];

export const WOOD_PALETTES = {
  oak: ["#2e1406", "#401c06", "#633107", "#743c0b"] as WoodColorQuad,
  birch: ["#4a3c31", "#6e5c4c", "#9c8772", "#bfa993"] as WoodColorQuad,
} as const;

export type WoodPaletteKey = keyof typeof WOOD_PALETTES;

export const DEFAULT_WOOD_PALETTE: WoodPaletteKey = "oak";

export function get_wood_palette(palette?: WoodPaletteKey): WoodColorQuad {
  return WOOD_PALETTES[palette ?? DEFAULT_WOOD_PALETTE];
}

type Rgb = readonly [number, number, number];

function parse_hex(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

const tree_canvas_cache = new Map<string, HTMLCanvasElement>();

/**
 * Remaps warm brown trunk pixels onto the target wood palette while leaving
 * green foliage untouched.
 */
export function recolor_tree_trunk_pixels(data: Uint8ClampedArray, palette: WoodPaletteKey): Uint8ClampedArray {
  const tones = get_wood_palette(palette).map(parse_hex);
  const out = new Uint8ClampedArray(data);
  for (let i = 0; i < out.length; i += 4) {
    const r = out[i];
    const g = out[i + 1];
    const b = out[i + 2];
    const a = out[i + 3];
    if (a <= 128 || r <= g || r < b || r - g < 8) continue;

    const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
    let rgb = tones[3];
    if (luminance < 36) rgb = tones[0];
    else if (luminance < 58) rgb = tones[1];
    else if (luminance < 78) rgb = tones[2];

    out[i] = rgb[0];
    out[i + 1] = rgb[1];
    out[i + 2] = rgb[2];
  }
  return out;
}

export function get_recolored_tree_canvas(sprite: HTMLImageElement, kind: "oak" | "pine", palette: WoodPaletteKey): HTMLCanvasElement {
  const key = `${kind}|${palette}|${sprite.width}x${sprite.height}`;
  const cached = tree_canvas_cache.get(key);
  if (cached) return cached;

  const canvas = document.createElement("canvas");
  canvas.width = sprite.width;
  canvas.height = sprite.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Failed to acquire 2D canvas context for tree trunk recolor");

  context.drawImage(sprite, 0, 0);
  const image_data = context.getImageData(0, 0, canvas.width, canvas.height);
  const recolored = recolor_tree_trunk_pixels(image_data.data, palette);
  context.putImageData(new ImageData(new Uint8ClampedArray(recolored), canvas.width, canvas.height), 0, 0);
  tree_canvas_cache.set(key, canvas);
  return canvas;
}
