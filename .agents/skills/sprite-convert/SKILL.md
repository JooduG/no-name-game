---
name: sprite-convert
description: >-
  Convert mockup images and magenta-background sprite sheets into 64x64 16-color
  RGBA PNG sprites and seamless tiles using NgenSprite, with shared palette
  locking, stray-island QC, enlarged preview inspection, and mandatory daemon teardown.
---

# Sprite Convert Workflow (`no-name-game`)

Use this workflow whenever converting character art or tile textures into `src/characters/<name>/` and `src/world/`.

## Steps

1. **Start NgenSprite server** (only for the duration of the conversion):

   ```powershell
   ngensprite serve
   ```

   Run with `IsDaemon: true` using `C:\Users\johng\.local\bin\ngensprite.exe`.

2. **Prepare character sprites (magenta background):**
   - Move source `.webp` files from the repo root into `scratch/` (gitignored) before converting so `git status` ends clean.
   - **Windows toolchain:** Pillow is not installed. Decode `.webp` inputs via `ffmpeg -y -i <in.webp> <out.png>`, and run per-pixel operations (border flood-fill chroma-key, fringe cleanup, tight-crop, 8-connected QC) in compiled C# (`Add-Type -TypeDefinition ... -ReferencedAssemblies System.Drawing`) using `LockBits` — never use interpreted PowerShell pixel loops (they stall on >1000px images).
   - Use **border flood-fill chroma-key** (`r > 170, g < 110, b > 130`) plus 1px adjacent magenta-fringe cleanup (`r > 120, b > 90, g < min(r, b) - 45`) so interior pink blush/highlights are never erased.
   - If splitting a multi-pose sheet, cut at the lowest-density vertical column valleys between poses.
   - Tight-crop each pose to its non-transparent bounding box, then bottom-align on a square transparent canvas with ~4% padding (feet aligned to `y = 61` to match `HERO.anchor.y = 61 / 64`).
   - **Facing direction:** Ensure standard character sprites natively face **right (`+X`)** to match `context.scale(player.facing, 1)` in `src/render.js`. Flip left-facing poses horizontally (`RotateNoneFlipX`) before or after conversion — **except** directional multi-angle sets (`spin_*`), which preserve their native facing.
   - Convert:

     ```powershell
     ngensprite convert <input.png> -s 64x64 --colors 16 --transparent -o <tmp_dir>
     ```

   - **Output filenames:** `ngensprite convert -o <tmp_dir>` writes hash filenames (`*.png`) instead of preserving the input basename. When batch-converting, map outputs by `LastWriteTime` (or use a fresh per-frame `-o` directory).

3. **Lock multi-frame palettes:**
   - For additional poses of the same character (`swing_*`, `idle_back`), re-quantize each converted frame to `idle.png`'s exact 16-color palette using redmean-weighted RGB distance while preserving binary `0/255` alpha.

4. **Convert seamless tiles (no magenta):**
   - Skip chroma-keying and convert directly with `--seamless`:

     ```powershell
     ngensprite convert <tile.webp> -s 64x64 --colors 16 --seamless -o <tmp_dir>
     ```

   - Verify seamlessness in a `2×2` tiled preview.

5. **QC & Preview:**
   - Check 8-connected alpha components to catch and remove any stray pixel islands from neighbouring frames.
   - Validate each final PNG:

     ```powershell
     ngensprite convert <final.png> --validate-only -s 64x64 --colors 16
     ```

   - Render an enlarged nearest-neighbour preview (`4×–8×`) on `#14171f` and visually inspect it with `read_file` before committing (confirm crisp pixels, no magenta fringe, and native right-facing `+X` orientation).

6. **Mandatory teardown:**
   - Stop the `ngensprite serve` daemon (`manage_task` `kill`) **before** reporting done. Never leave it running in the background.
