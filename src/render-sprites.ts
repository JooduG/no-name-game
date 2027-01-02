import type { CharacterDefinition } from "./entities/character/character.ts";
import type { DummyDefinition } from "./entities/dummy/dummy.ts";
import type { SlimeDefinition } from "./entities/slime/slime.ts";
import { WEAPON_LIST, type WeaponDefinition } from "./entities/weapons/index.ts";
import { WORLD_TILES, type WorldSprites } from "./world/world.ts";

interface RigSprites {
  [key: string]: HTMLImageElement | Record<string, HTMLCanvasElement> | Array<HTMLCanvasElement | null> | undefined;
  flashes: Record<string, HTMLCanvasElement>;
  tunic_variants?: Array<HTMLCanvasElement | null>;
}

interface SlimeSprites {
  idle: HTMLImageElement;
  squash: HTMLImageElement;
  hop: HTMLImageElement;
  land: HTMLImageElement;
  hurt: HTMLImageElement;
  hurt_flash?: HTMLCanvasElement;
  telegraph: HTMLImageElement;
  lunge: HTMLImageElement;
  back: HTMLImageElement;
  death: HTMLImageElement;
}

export interface GameSprites {
  rig: RigSprites;
  weapons: Record<string, HTMLImageElement>;
  weapon_flashes: Record<string, HTMLCanvasElement>;
  dummy: HTMLImageElement;
  dummy_flash: HTMLCanvasElement;
  slime: SlimeSprites | null;
  world: WorldSprites;
}

function load_image(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Failed to load sprite: ${url}`));
    image.src = url;
  });
}

export function tint_canvas_silhouette(canvas: HTMLCanvasElement, color: string): void {
  const context = canvas.getContext("2d");
  if (!context) return;
  context.globalCompositeOperation = "source-in";
  context.fillStyle = color;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.globalCompositeOperation = "source-over";
}

function make_white_silhouette(image: HTMLImageElement): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Failed to acquire 2D canvas context for flash silhouette");
  context.drawImage(image, 0, 0);
  tint_canvas_silhouette(canvas, "#ffffff");
  return canvas;
}

function make_tinted_canvas(image: HTMLImageElement, color: string): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Failed to acquire 2D canvas context for tunic tint");
  context.drawImage(image, 0, 0);
  context.globalCompositeOperation = "multiply";
  context.fillStyle = color;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.globalCompositeOperation = "destination-in";
  context.drawImage(image, 0, 0);
  return canvas;
}

async function load_entity_sprites(entity: SlimeDefinition): Promise<SlimeSprites> {
  const [idle, squash, hop, land, hurt, telegraph, lunge, back, death] = await Promise.all([
    load_image(entity.sprites.idle),
    load_image(entity.sprites.squash),
    load_image(entity.sprites.hop),
    load_image(entity.sprites.land),
    load_image(entity.sprites.hurt),
    load_image(entity.sprites.telegraph),
    load_image(entity.sprites.lunge),
    load_image(entity.sprites.back),
    load_image(entity.sprites.death),
  ]);
  return {
    idle,
    squash,
    hop,
    land,
    hurt,
    hurt_flash: make_white_silhouette(hurt),
    telegraph,
    lunge,
    back,
    death,
  };
}

async function load_rig_sprites(player_def: CharacterDefinition): Promise<RigSprites> {
  const loaded: RigSprites = { flashes: {} };
  await Promise.all(
    Object.entries(player_def.sprites).map(async ([key, url]) => {
      loaded[key] = await load_image(url);
    }),
  );
  for (const [key, img] of Object.entries(loaded)) {
    if (img instanceof HTMLImageElement) {
      loaded.flashes[key] = make_white_silhouette(img);
    }
  }
  const tunic = player_def.rig?.tunic;
  const tunic_img = tunic ? loaded[tunic.sprite] : undefined;
  if (tunic && tunic_img instanceof HTMLImageElement) {
    loaded.tunic_variants = tunic.variants.map((variant) => (variant.color ? make_tinted_canvas(tunic_img, variant.color) : null));
  }
  return loaded;
}

async function load_weapon_sprites(
  weapons: WeaponDefinition[],
): Promise<{ sprites: Record<string, HTMLImageElement>; flashes: Record<string, HTMLCanvasElement> }> {
  const sprites: Record<string, HTMLImageElement> = {};
  const flashes: Record<string, HTMLCanvasElement> = {};
  await Promise.all(
    weapons
      .filter((weapon): weapon is WeaponDefinition & { sprite_url: string } => Boolean(weapon.sprite_url))
      .map(async (weapon) => {
        const img = await load_image(weapon.sprite_url);
        sprites[weapon.id] = img;
        flashes[weapon.id] = make_white_silhouette(img);
      }),
  );
  return { sprites, flashes };
}

export async function load_game_sprites(player_def: CharacterDefinition, dummy: DummyDefinition, slime: SlimeDefinition | null): Promise<GameSprites> {
  const world_tile_entries = await Promise.all(Object.entries(WORLD_TILES).map(async ([key, url]) => [key, await load_image(url)] as const));
  const world_tiles = Object.fromEntries(world_tile_entries) as WorldSprites;
  const [rig_sprites, weapon_assets, dummy_idle, slime_sprites] = await Promise.all([
    load_rig_sprites(player_def),
    load_weapon_sprites(WEAPON_LIST),
    load_image(dummy.sprites.idle),
    slime ? load_entity_sprites(slime) : Promise.resolve(null),
  ]);
  return {
    rig: rig_sprites,
    weapons: weapon_assets.sprites,
    weapon_flashes: weapon_assets.flashes,
    dummy: dummy_idle,
    dummy_flash: make_white_silhouette(dummy_idle),
    slime: slime_sprites,
    world: world_tiles,
  };
}
