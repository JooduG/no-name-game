export type ColorTriple = readonly [number, number, number];
type BorderStyle = "crisp" | "overhang" | "soft";
type WeaveType = "grass_weave" | "dirt_grain" | "forest_floor";
type BiomeKey = "dirt" | "meadow" | "forest" | "water_deep" | "water_shallow";

interface WeavePattern {
  cell_w: number;
  cell_h: number;
  bar_w: number;
  bar_h: number;
  density: number;
}

export interface BiomeDefinition {
  id: number;
  priority: number;
  is_water?: boolean;
  isLiquid: boolean;
  supports_foliage: boolean;
  palette: readonly [string, string, string, string];
  weave_type: WeaveType | null;
  weave_color: string;
  motifs: readonly string[];
  motif_density: number;
  border_style: BorderStyle;
}

// Data-driven low-contrast base weave patterns (staggered horizontal micro-clusters).
export const WEAVES: Record<WeaveType, WeavePattern> = {
  grass_weave: { cell_w: 12, cell_h: 4, bar_w: 4, bar_h: 1, density: 0.45 },
  dirt_grain: { cell_w: 10, cell_h: 4, bar_w: 3, bar_h: 1, density: 0.42 },
  forest_floor: { cell_w: 12, cell_h: 5, bar_w: 4, bar_h: 2, density: 0.48 },
};

// Declarative biome definitions: add a new biome (sand, snow, stone) purely as data.
export const BIOMES: Record<BiomeKey, BiomeDefinition> = {
  dirt: {
    id: 0,
    priority: 1,
    isLiquid: false,
    supports_foliage: false,
    palette: ["#6b4931", "#966d46", "#a87e52", "#bd9566"], // shadow, base, mid, highlight
    weave_type: "dirt_grain",
    weave_color: "#8a633f",
    motifs: ["dirt_grain", "pebble_small", "pebble_wide"],
    motif_density: 0.22,
    border_style: "crisp",
  },
  meadow: {
    id: 1,
    priority: 2,
    isLiquid: false,
    supports_foliage: true,
    palette: ["#2d6a3b", "#4b8e3d", "#589e42", "#7ab84d"],
    weave_type: "grass_weave",
    weave_color: "#458539",
    motifs: ["grass_wide", "grass_small", "grass_pocket"],
    motif_density: 0.26,
    border_style: "overhang",
  },
  forest: {
    id: 2,
    priority: 3,
    isLiquid: false,
    supports_foliage: true,
    palette: ["#1d472c", "#2e6132", "#3b7438", "#508c41"],
    weave_type: "forest_floor",
    weave_color: "#29582e",
    motifs: ["pine_needles", "twig", "moss_pad"],
    motif_density: 0.3,
    border_style: "soft",
  },
  water_deep: {
    id: 3,
    priority: 0,
    is_water: true,
    isLiquid: true,
    supports_foliage: false,
    palette: ["#154b75", "#1f6aa0", "#2779b5", "#358dc9"],
    weave_type: null,
    weave_color: "#1b5f90",
    motifs: [],
    motif_density: 0,
    border_style: "soft",
  },
  water_shallow: {
    id: 4,
    priority: 0,
    is_water: true,
    isLiquid: true,
    supports_foliage: false,
    palette: ["#1e6294", "#2a7eb8", "#3991cc", "#51a8de"],
    weave_type: null,
    weave_color: "#2572a8",
    motifs: [],
    motif_density: 0,
    border_style: "soft",
  },
};

export const BIOME_LIST: BiomeDefinition[] = Object.values(BIOMES).sort((a, b) => a.id - b.id);

// Stamp roles: 0=skip, 1=biome shadow, 2=biome mid, 3=biome highlight,
// 4=muted gray pebble body, 5=muted gray pebble top, 6=twig/needle dark, 7=needle ochre.
export const STAMPS: Record<string, readonly string[]> = {
  grass_wide: ["020020", "232032", "011110"],
  grass_small: ["02020", "23232", "01110"],
  grass_pocket: ["002020", "023232", "011110"],
  dirt_grain: ["03330", "11110"],
  pebble_small: ["540", "111"],
  pebble_wide: ["0540", "1111"],
  pine_needles: ["60706", "01670"],
  twig: ["66060", "01660"],
  moss_pad: ["022200", "223220", "011110"],
};

// Flat-bottomed pixel turf-patch masks used to interlock soft biome seams.
export const SEAM_PATCHES: readonly (readonly string[])[] = [
  ["00111100", "01111110", "11111111"],
  ["0111000", "1111110", "0111111"],
];

function parse_hex_rgb(hex: string): ColorTriple {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export const PALETTE_RGB: ColorTriple[][] = BIOME_LIST.map((biome) => biome.palette.map(parse_hex_rgb));
export const WEAVE_RGB: ColorTriple[] = BIOME_LIST.map((biome) => parse_hex_rgb(biome.weave_color));
export const EXTRA_ROLES: Record<number, ColorTriple> = {
  4: parse_hex_rgb("#646b73"), // muted pebble body
  5: parse_hex_rgb("#8b9299"), // muted pebble top (no pure white)
  6: parse_hex_rgb("#6b5034"), // twig / dark pine needle
  7: parse_hex_rgb("#8c6d46"), // ochre pine needle highlight
};

export const BANK_WALL_RGB: ColorTriple = parse_hex_rgb("#5c4a2e");
export const BANK_WALL_DARK_RGB: ColorTriple = parse_hex_rgb("#473822");
export const BANK_WALL_LIP_RGB: ColorTriple = parse_hex_rgb("#6e5938");
