# Sprite Convert Known Pitfalls & Failure Parables

> **Tier 2 Empirical Scar Tissue**: Read this ledger before converting `.webp` mockups, chroma-keying magenta backgrounds, slicing sprite sheets, or running `ngensprite` jobs.

---

## Pitfalls

### `[PF-001]` Global Chroma-Key Erasing Interior Blush vs. Enclosed Magenta Pockets (Occurrences: 3)

- **Trigger**: Removing bright `#FF00FF` / magenta studio backgrounds from AI-generated character mockups or multi-pose sheets.
- **Wrong Behavior (Root Cause)**:
  1. Running a single global per-pixel threshold (`r > 170, g < 110, b > 130`) across the entire image punches transparent holes through warm interior pixels (pink cheek blush, skin highlights, warm cape shading).
  2. Switching to exterior border flood-fill alone protects interior blush, but leaves bright magenta islands trapped inside closed loops (between legs, under bent arms, inside greatsword hilt guards).
- **Correct Behavior (Prevention Rule)**: Always run the **two-stage chroma-key** in `references/csharp-pixel-pipeline.md`:
  1. Exterior 4-connected border flood-fill (`r > 170, g < 110, b > 130`) + 1px adjacent fringe pass (`r > 120, b > 90, g < min(r, b) - 45`).
  2. Interior enclosed-pocket sweep using a strict pure-magenta threshold (`r > 210, g < 60, b > 180`) + 1px adjacent fringe pass around cleared pocket pixels, then visually confirm on a `#14171f` preview sheet.

---

### `[PF-002]` Interpreted PowerShell Pixel Loops & `.webp` `System.Drawing` Decode Crash (Occurrences: 2)

- **Trigger**: Decoding `.webp` source art or running per-pixel flood-fill, bounding-box crop, or connected-component QC on Windows.
- **Wrong Behavior (Root Cause)**: Calling `python -c "from PIL ..."` fails because Pillow is not installed; passing `.webp` directly to .NET `System.Drawing.Bitmap` throws `OutOfMemoryException` / `ArgumentException` (GDI+ lacks a native WebP codec); and writing interpreted PowerShell `for ($y...) { $bmp.GetPixel($x,$y) }` loops stalls for minutes on `1024×1024+` mockup sheets.
- **Correct Behavior (Prevention Rule)**: Decode `.webp` to `.png` first via `ffmpeg -y -i <in.webp> <out.png>` (except `--seamless` world tiles, which `ngensprite convert` accepts directly), and run all pixel manipulation inside compiled C# (`Add-Type -ReferencedAssemblies System.Drawing`) using `Bitmap.LockBits` byte buffers.

---

### `[PF-003]` `ngensprite convert -o` Hashed Filename Collisions in Batch Runs (Occurrences: 2)

- **Trigger**: Converting multiple animation frames (`swing_0..3`, `spin_0..3`) into the same `-o scratch/out` directory.
- **Wrong Behavior (Root Cause)**: `ngensprite convert` writes content-hashed filenames (e.g. `01a2cbfbaeb481eb5539cce2.png`) instead of preserving `<input_basename>.png`. Dumping multiple frames into one shared output directory scrambles frame order or relies on fragile `LastWriteTime` sorting.
- **Correct Behavior (Prevention Rule)**: Pass a dedicated, freshly created output directory per frame (`-o scratch/<task>/out_<frame>`), assert exactly one `*.png` exists inside it, and copy it deterministically to its target name.

---

### `[PF-004]` Flipping Rotational `spin_*` Frames or Reversing Spin Order (Occurrences: 2)

- **Trigger**: Applying the standard "all character sprites face right (`+X`)" rule to 360° rotational animation sets (`spin_0..3`).
- **Wrong Behavior (Root Cause)**: Flipping `spin_2` (`-X` left-facing pose) horizontally to face right ruins the 4-angle rotation because `draw_player` in `src/render.js` locks `facing = 1` during `charge_attack` (`active` and `recovery`) and relies on `get_charge_attack_release_frame` in `src/characters/cowen/cowen.js` starting at index `0` when `release_base_facing >= 0` (right) and index `2` when `release_base_facing < 0` (left).
- **Correct Behavior (Prevention Rule)**: Only normalize standard mirrored poses (`idle`, `idle_back`, `swing_*`) to face right (`+X`). Preserve native facing on directional 360° sets and enforce exact index order: `spin_0` = right (`+X`), `spin_1` = front/down (`+Y`), `spin_2` = left (`-X`), `spin_3` = back/up (`-Y`).

---

### `[PF-005]` Standalone Frame Quantization Causing Cross-Frame Palette Shimmer (Occurrences: 2)

- **Trigger**: Running `ngensprite convert --colors 16` independently on secondary character frames (`idle_back`, `swing_*`, `spin_*`) and shipping the raw output without locking to `idle.png`.
- **Wrong Behavior (Root Cause)**: Independent k-means / median-cut quantization picks slightly shifted RGB centroids depending on how much steel blade vs. cloak vs. skin appears in each pose (empirically observed in early `src/characters/cowen/idle_back.png`, where `12 of 12` quantized colors drifted slightly from `idle.png`, whereas palette-locked `swing_0..3` and `spin_0..3` have `0` drifted colors). During fast animation playback, armor and skin visibly flicker between frames.
- **Correct Behavior (Prevention Rule)**: Treat `<character>/idle.png` as the canonical 16-color master palette. After `ngensprite convert`, run the Redmean RGB Palette Locker (`references/csharp-pixel-pipeline.md`) on every non-idle pose for that character and verify with `validate-sprites.js --strict-palette`.

---

### `[PF-006]` Semi-Transparent Alpha Fringe Breaking Hit-Flash Silhouette & Crisp Scaling (Occurrences: 1)

- **Trigger**: Resizing or saving character PNGs with bilinear filtering or soft alpha edges (`0 < alpha < 255`).
- **Wrong Behavior (Root Cause)**: `make_white_silhouette` in `src/render.js` uses Canvas 2D `globalCompositeOperation = "source-in"` to tint hit targets solid `#ffffff`, and the camera renders at integer `CAMERA_ZOOM = 2` with `imageSmoothingEnabled = false`. Semi-transparent border pixels turn into bloated white halos during hit-flash and muddy outlines against `#14171f` floors.
- **Correct Behavior (Prevention Rule)**: Clamp character alpha strictly to binary `0` or `255` (`alpha >= 128 ? 255 : 0`) during C# post-processing, and enforce `alphas: [255]` (`100%` opaque) on world tiles.

---

### `[PF-007]` Orphaned `ngensprite serve` Daemon Left Running After Task Completion (Occurrences: 2)

- **Trigger**: Starting `ngensprite serve` with `IsDaemon: true` for CLI conversions and reporting completion right after `git commit` or `vp test`.
- **Wrong Behavior (Root Cause)**: Background daemons hold local ports and GPU/CPU worker memory indefinitely across subsequent turns, violating the workspace `AGENTS.md` NgenSprite daemon invariant.
- **Correct Behavior (Prevention Rule)**: Always call `manage_task` (`Action: "list"` -> `Action: "kill"`) to stop `ngensprite serve` before sending your final message — even if a conversion step failed mid-way.
