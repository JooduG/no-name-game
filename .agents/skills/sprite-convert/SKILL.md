---
name: sprite-convert
description: >-
  Use when converting character art, magenta-background sprite sheets, or tile
  textures into 64x64 16-color RGBA PNGs for `src/characters/` or `src/world/`.
  Do NOT use for code-drawn combat telegraphs or non-sprite UI assets.
---

# Sprite Convert Workflow

Convert character sprites and tile textures into `64×64`, 16-color RGBA PNGs using NgenSprite.

## Non-Negotiable Rules

- **Output:** `64×64` 16-color RGBA PNGs in `src/characters/<name>/` or `src/world/`.
- **Scratch hygiene:** Move source `.webp` files out of the repo root into `scratch/` (gitignored) before converting.
- **Windows toolchain:** Decode `.webp` with `ffmpeg -y -i <in.webp> <out.png>`. Run all pixel operations in compiled C# (`Add-Type -TypeDefinition ... -ReferencedAssemblies System.Drawing`) using `LockBits` — never use interpreted PowerShell pixel loops.
- **Daemon lifecycle:** Start `C:\Users\johng\.local\bin\ngensprite.exe serve` (`IsDaemon: true`) only for the conversion, and **kill it via `manage_task` before reporting done**.

## Character Sprites (Magenta Background)

1. **Chroma-key:**
   - Border flood-fill (`r > 170, g < 110, b > 130`) + 1px adjacent magenta-fringe pass (`r > 120, b > 90, g < min(r, b) - 45`) so interior pink blush/highlights survive.
   - Enclosed background pockets (between legs, under arms, inside handles): clear interior pure-magenta (`r > 210, g < 60, b > 180`) + the same 1px fringe pass.
2. **Split, crop & align:**
   - Multi-pose sheets: cut at lowest-density vertical column valleys between poses.
   - Tight-crop each pose to its non-transparent bounds, then bottom-align on a square transparent canvas with ~4% padding (feet at `y = 61` to match `<CHARACTER>.anchor.y = 61 / 64`).
3. **Facing:**
   - Standard sprites must natively face **right (`+X`)** to match `context.scale(player.facing, 1)` in `src/render.js` (flip left-facing poses with `RotateNoneFlipX`).
   - **Exception:** Directional sets (`spin_*`) keep native facing and order `spin_0` = right (`+X`), `spin_2` = left (`-X`).
4. **Convert:**
   - Pass a fresh per-frame `-o` directory because `ngensprite convert` writes hashed filenames:

   ```powershell
   ngensprite convert <input.png> -s 64x64 --colors 16 --transparent -o <tmp_dir>/<frame>
   ```

5. **Lock palette:**
   - Re-quantize all extra poses/frames (`idle_back`, `swing_*`, `spin_*`) to `idle.png`'s exact 16-color palette using redmean-weighted RGB distance while preserving binary `0/255` alpha.

## Seamless Tiles (No Magenta)

- Pass `.webp` directly (skip `ffmpeg` and chroma-keying):

  ```powershell
  ngensprite convert <tile.webp> -s 64x64 --colors 16 --seamless -o <tmp_dir>/<tile>
  ```

- Verify seamlessness in a `2×2` tiled preview.

## QC & Teardown

1. **Stray islands:** Inspect 8-connected alpha components and remove edge/bleed artifacts (keep intentional detached details like glints or sparks).
2. **Validate:**

   ```powershell
   ngensprite convert <final.png> --validate-only -s 64x64 --colors 16
   ```

3. **Visual inspect:** Render a `4×–8×` nearest-neighbour preview on `#14171f` and inspect it with `read_file` (crisp pixels, no magenta fringe or holes, correct native facing).
4. **Stop daemon:** Kill `ngensprite serve` (`manage_task` `kill`) before reporting done.
