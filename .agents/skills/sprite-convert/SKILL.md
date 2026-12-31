---
name: sprite-convert
description: "Converts character mockups, magenta-background sprite sheets, and environment textures into 64x64 16-color RGBA PNG sprites and seamless tiles via NgenSprite and compiled C# LockBits helpers. Use when adding, slicing, palette-locking, or auditing PNG sprites in `src/characters/<name>/` or `src/world/`, decoding `.webp` sources, or validating `idle.png`, `swing_*`, `spin_*`, `floor.png`, and `wall.png` assets. Do NOT use for Canvas 2D combat telegraphs in `src/render.js`, ability phase tuning, or non-sprite CSS/UI styling."
---

# Sprite Convert & Pixel-Art Asset Pipeline

Convert raw `.webp` mockups, magenta-keyed pose sheets, and tile textures into crisp `64×64`, 16-color RGBA PNGs wired into `src/characters/<name>/` and `src/world/`.

> [!IMPORTANT]
> Read [PITFALLS.md](./PITFALLS.md) (`[PF-001]`–`[PF-007]`) before decoding `.webp` sources, writing chroma-key masks, batching `ngensprite convert`, or flipping directional animation frames.

## 1. Codebase Asset & Renderer Contract

Every PNG shipped under `src/characters/` and `src/world/` must satisfy the runtime contracts enforced by `src/render.js`, `src/world/world.js`, and `src/game.test.js` (`seen: 13 of 13` shipped PNGs):

| Property                    | Character Sprites (`src/characters/<name>/*.png`)                                                        | World Tiles (`src/world/*.png`)                                                             | Runtime Consumer                                                              |
| :-------------------------- | :------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------ | :---------------------------------------------------------------------------- |
| **Dimensions & Encoding**   | `64×64`, 8-bit Truecolor RGBA (`colorType = 6`)                                                          | `64×64`, 8-bit Truecolor RGBA (`colorType = 6`)                                             | `assert_valid_png` in `src/game.test.js`                                      |
| **Opaque Color Budget**     | `<= 16` unique opaque RGB colors (`12–16`)                                                               | `<= 16` unique opaque RGB colors (`16`)                                                     | `ngensprite convert --colors 16`                                              |
| **Alpha Channel**           | Strictly binary `[0, 255]` (`0` anti-aliased fringe pixels)                                              | `100%` opaque `[255]` across full `0..63 × 0..63` bleed                                     | `make_white_silhouette` (`source-in`) & `imageSmoothingEnabled = false`       |
| **Foot Baseline & Padding** | Tight-cropped, centered horizontally, bottom-aligned to `maxY = 61` (`60–61`, `~4%` margin)              | Seamless edge-to-edge (`--seamless`), projected vertically by `PROJECTION_Y = Math.SQRT1_2` | `<CHARACTER>.anchor = { x: 0.5, y: 61 / 64 }` in `draw_player` / `draw_dummy` |
| **Native Facing**           | Right (`+X`) for standard poses (`idle`, `idle_back`, `swing_*`); preserved 4-way angles for `spin_0..3` | Orientation-locked seamless pattern (`floor.png`) or front elevation (`wall.png`)           | `context.scale(facing, 1)` (`facing = 1` locked during spin)                  |
| **Palette Consistency**     | Extra frames (`idle_back`, `swing_*`, `spin_*`) locked to sibling `idle.png`'s 16-color palette          | Independent 16-color tile palette per surface                                               | Prevents cross-frame hue shimmer during `swing` / `spin` playback             |
| **Module Registration**     | Static imports on `<CHARACTER>.sprites` (named poses as strings, multi-frame clips as arrays)            | Static imports exported as `FLOOR_TILE` / `WALL_TILE` in `src/world/world.js`               | `load_game_sprites` in `src/render.js`                                        |

## 2. Progressive Disclosure Routing (1-Hop)

Load only the supporting file required for your active step:

| Task Condition                                                                                                                                                                         | Target File                                                                  |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------- |
| Avoiding chroma-key blush loss, hashed filename collisions, spin-facing bugs, or PowerShell stalls                                                                                     | [PITFALLS.md](./PITFALLS.md)                                                 |
| Running `ffmpeg` `.webp` decode, C# `LockBits` 2-stage chroma-key, sheet splitting, `y = 61` padding, redmean palette lock, 8-connected island QC, or `4×–8×` `#14171f` preview sheets | [references/csharp-pixel-pipeline.md](./references/csharp-pixel-pipeline.md) |
| Deterministically auditing PNG headers, `<= 16` colors, binary alpha, magenta leaks, `y = 61` foot alignment, and `idle.png` palette drift                                             | [scripts/validate-sprites.js](./scripts/validate-sprites.js)                 |

## 3. Non-Negotiable Guardrails (Low Freedom)

1. **Quarantine Raw Inputs in `scratch/` First:** Move incoming `.webp` or raw mockup files out of the repository root into `scratch/` (gitignored) before processing so `git status` never leaks temporary assets.
2. **Compiled C# `LockBits` + `ffmpeg` Only (`[PF-002]`):** Pillow is not installed on this Windows host and .NET `System.Drawing` cannot decode `.webp`. Always decode `.webp` via `ffmpeg -y -i <in.webp> <out.png>` and execute pixel loops in compiled C# (`Add-Type -ReferencedAssemblies System.Drawing`) with `LockBits` — never use interpreted PowerShell `GetPixel`/`SetPixel` loops, which stall on `>1000px` sheets.
3. **Two-Stage Chroma-Key to Protect Interior Blush (`[PF-001]`):** Never apply a global loose magenta threshold across the whole image, or pink cheek blush and warm highlights will turn into transparent holes. Run border flood-fill (`r > 170, g < 110, b > 130`) + 1px adjacent fringe cleanup (`r > 120, b > 90, g < min(r, b) - 45`), then clear enclosed interior background pockets (between legs, under arms, inside sword hilts) using strict pure-magenta (`r > 210, g < 60, b > 180`) + the same 1px fringe pass.
4. **Fresh Per-Frame `-o` Directories (`[PF-003]`):** `ngensprite convert -o <dir>` writes content-hashed `*.png` filenames rather than preserving the input basename. Always pass an isolated per-frame directory (`-o scratch/sprite-convert/out_<frame>`) so frame mapping is deterministic.
5. **Right-Facing Standard Poses vs. 4-Way Rotational Sets (`[PF-004]`):** Standard poses must face right (`+X`) (`RotateNoneFlipX` if drawn left-facing) because `draw_player` mirrors left aim with `context.scale(-1, 1)`. Rotational sets (`spin_0..3`) render with `facing = 1` locked and must preserve native directions in exact order: `spin_0` right (`+X`), `spin_1` front (`+Y`), `spin_2` left (`-X`), `spin_3` back (`-Y`), so `get_charge_attack_release_frame` starts at `0` when facing right and `2` when facing left.
6. **Mandatory `ngensprite serve` Teardown (`[PF-007]`):** Start `C:\Users\johng\.local\bin\ngensprite.exe serve` (`IsDaemon: true`) only for the active conversion job and terminate it via `manage_task` (`Action: "kill"`) before reporting completion.

## 4. Operating Modes

### Mode A — Character Sprites & Multi-Pose Sheets (Magenta Background)

1. **Stage & Start Daemon:** Move source `.webp` files to `scratch/<task>/` and start `C:\Users\johng\.local\bin\ngensprite.exe serve` (`IsDaemon: true`).
2. **Decode, Chroma-Key & Slice:** Follow [references/csharp-pixel-pipeline.md](./references/csharp-pixel-pipeline.md) to decode via `ffmpeg`, run the 2-stage chroma-key, split multi-pose sheets along lowest-density vertical column valleys, flip standard left-facing poses (`RotateNoneFlipX`), tight-crop, and pad onto a square transparent canvas so feet land at `y = 61` (`64×64` scale).
3. **Downsample & Quantize:** Convert each prepared frame into its own output folder:

   ```powershell
   & "C:\Users\johng\.local\bin\ngensprite.exe" convert <prep.png> -s 64x64 --colors 16 --transparent -o scratch/<task>/out_<frame>
   ```

4. **Lock Palette & Scrub Islands:** If converting secondary poses (`idle_back`, `swing_*`, `spin_*`), re-quantize each `64×64` output to `<character>/idle.png`'s exact 16-color palette using redmean RGB distance while clamping alpha to binary `0/255`, then remove stray 8-connected edge/bleed islands (preserving intentional detached sparks or blade glints).
5. **Place & Wire:** Copy final PNGs to `src/characters/<name>/<frame>.png`, import statically in `src/characters/<name>/<name>.js`, and add coverage in `src/game.test.js` if adding a new sprite slot.

### Mode B — Seamless World Tiles (Opaque Surface Textures)

1. **Start Daemon & Convert Directly:** Skip `ffmpeg` and chroma-keying; pass the source `.webp` straight to NgenSprite with `--seamless` (no `--transparent`):

   ```powershell
   & "C:\Users\johng\.local\bin\ngensprite.exe" convert scratch/<task>/<tile>.webp -s 64x64 --colors 16 --seamless -o scratch/<task>/out_<tile>
   ```

2. **Verify Tiling & Place:** Compose a `2×2` tiled preview (including `PROJECTION_Y` vertical squash check for floor tiles), inspect with `read_file`, and copy to `src/world/<tile>.png`.

### Mode C — Audit & Palette-Drift Repair

1. Run `scripts/validate-sprites.js --strict-palette` to locate frames whose colors drifted from `<character>/idle.png` or leaked semi-transparent/magenta pixels.
2. Run the Redmean Palette Locker in [references/csharp-pixel-pipeline.md](./references/csharp-pixel-pipeline.md) against `<character>/idle.png` and re-verify.

## 5. Deterministic Verification Loop & Pre-Done Checklist

Run all three automated checks plus visual inspection before stopping the daemon and committing:

```powershell
node .agents/skills/sprite-convert/scripts/validate-sprites.js --summary --format json --strict-palette --target src/characters/<name>
& "C:\Users\johng\.local\bin\ngensprite.exe" convert <final.png> --validate-only -s 64x64 --colors 16
npx vp test run
```

### Tier 0 — Ship-Blockers

- [ ] `validate-sprites.js` exits `0` (`64×64` RGBA8, `<= 16` colors, binary `0/255` alpha on characters or full-bleed `255` on tiles, `0` magenta-fringe pixels, `maxY` in `60..61`).
- [ ] Secondary character poses pass `--strict-palette` (`0` drifted colors vs sibling `idle.png`).
- [ ] `ngensprite convert --validate-only -s 64x64 --colors 16` passes on every new/modified PNG.
- [ ] Enlarged `4×–8×` nearest-neighbour preview on `#14171f` rendered to `scratch/` and visually inspected via `read_file` (no enclosed magenta holes, amputated details, or backwards facing).
- [ ] `ngensprite serve` daemon stopped via `manage_task` (`kill`) and `git status` shows zero stray files outside `src/`.

### Tier 1 — Polish

- [ ] Multi-frame animations (`swing`, `spin`) share consistent silhouette scale and `y = 61` foot contact without vertical jitter across frames.
- [ ] Seamless world tiles show zero grid-line repetition seams in a `2×2` preview.
