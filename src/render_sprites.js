import { WEAPON_LIST } from "./entities/weapons/index.js";
import { WORLD_TILES } from "./world/world.ts";

function load_image(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Failed to load sprite: ${url}`));
    image.src = url;
  });
}

function make_white_silhouette(image) {
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext("2d");
  context.drawImage(image, 0, 0);
  context.globalCompositeOperation = "source-in";
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}

function make_tinted_canvas(image, color) {
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext("2d");
  context.drawImage(image, 0, 0);
  context.globalCompositeOperation = "multiply";
  context.fillStyle = color;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.globalCompositeOperation = "destination-in";
  context.drawImage(image, 0, 0);
  return canvas;
}

async function load_entity_sprites(entity) {
  const loaded = {};
  await Promise.all(
    Object.entries(entity.sprites).map(async ([key, value]) => {
      if (Array.isArray(value)) {
        loaded[key] = await Promise.all(value.map((url) => load_image(url)));
      } else {
        loaded[key] = await load_image(value);
      }
    }),
  );
  if (loaded.hurt) {
    loaded.hurt_flash = make_white_silhouette(loaded.hurt);
  }
  return loaded;
}

async function load_rig_sprites(player_def) {
  const loaded = {};
  await Promise.all(
    Object.entries(player_def.sprites).map(async ([key, url]) => {
      loaded[key] = await load_image(url);
    }),
  );
  loaded.flashes = {};
  for (const [key, img] of Object.entries(loaded)) {
    if (img instanceof HTMLImageElement) {
      loaded.flashes[key] = make_white_silhouette(img);
    }
  }
  const tunic = player_def.rig?.tunic;
  if (tunic && loaded[tunic.sprite]) {
    loaded.tunic_variants = tunic.variants.map((variant) => (variant.color ? make_tinted_canvas(loaded[tunic.sprite], variant.color) : null));
  }
  return loaded;
}

async function load_weapon_sprites(weapons) {
  const sprites = {};
  const flashes = {};
  await Promise.all(
    weapons
      .filter((weapon) => weapon.sprite_url)
      .map(async (weapon) => {
        const img = await load_image(weapon.sprite_url);
        sprites[weapon.id] = img;
        flashes[weapon.id] = make_white_silhouette(img);
      }),
  );
  return { sprites, flashes };
}

export async function load_game_sprites(player_def, dummy, slime) {
  const world_tile_entries = await Promise.all(Object.entries(WORLD_TILES).map(async ([key, url]) => [key, await load_image(url)]));
  const world_tiles = Object.fromEntries(world_tile_entries);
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
