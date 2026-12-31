# C# `LockBits` & PowerShell Pixel-Art Pipeline Recipes

Copy-ready Windows PowerShell 5.1 + compiled C# (`System.Drawing` `LockBits`) recipes for `no-name-game`. Run all intermediate files inside `scratch/sprite-convert/` so the repository working tree stays clean.

> [!NOTE]
> Remember PowerShell 5.1 chaining rules: never use `&&`; chain dependent commands with `; if ($?) { ... }` and pipe inline scripts safely.

---

## 1. Decode `.webp` Sources via `ffmpeg`

Move incoming `.webp` files out of the repo root into `scratch/sprite-convert/` first, then decode to lossless 32-bit PNG:

```powershell
New-Item -ItemType Directory -Force -Path "scratch/sprite-convert" | Out-Null
ffmpeg -y -i "scratch/sprite-convert/raw_sheet.webp" "scratch/sprite-convert/raw_sheet.png"
```

---

## 2. Compiled C# `SpritePipeline` Helper (Load Once per PowerShell Session)

This helper provides fast `LockBits` implementations for:

- **`ChromaKeyTwoStage`**: Border flood-fill (`r > 170, g < 110, b > 130`) + 1px fringe pass (`r > 120, b > 90, g < min(r, b) - 45`), followed by enclosed interior pure-magenta pocket removal (`r > 210, g < 60, b > 180`) + 1px fringe pass.
- **`FindColumnValleys`**: Finds lowest-density vertical split columns between poses on a horizontal strip.
- **`CropPadFor64`**: Tight-crops non-transparent pixels, optionally flips left-facing poses (`flipHorizontal: true`), and places the pose on a square transparent canvas sized so downsampling to `64×64` lands the feet at `y = 61` (`anchor.y = 61 / 64`, `~4.7%` bottom margin and `~3.1%` top/side margin).
- **`LockPaletteToReference`**: Re-quantizes a `64×64` frame to `idle.png`'s exact 16-color palette using **redmean-weighted RGB distance** and clamps alpha to binary `0/255`.
- **`RemoveStrayIslands`**: Removes tiny 8-connected alpha components (`<= maxIslandPixels`) touching edges or bled from adjacent sheet columns.
- **`RenderPreviewStrip` / `RenderTilePreview2x2`**: Renders crisp `4×–8×` nearest-neighbour inspection sheets on `#14171f` (`src/render.js` background color) for visual inspection with `read_file`.

```powershell
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

public static class SpritePipeline
{
    private static byte[] LockReadWrite(Bitmap bmp, out BitmapData data)
    {
        data = bmp.LockBits(new Rectangle(0, 0, bmp.Width, bmp.Height), ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
        byte[] buf = new byte[Math.Abs(data.Stride) * bmp.Height];
        Marshal.Copy(data.Scan0, buf, 0, buf.Length);
        return buf;
    }

    private static void UnlockWrite(Bitmap bmp, BitmapData data, byte[] buf)
    {
        Marshal.Copy(buf, 0, data.Scan0, buf.Length);
        bmp.UnlockBits(data);
    }

    private static bool IsBorderMagenta(byte r, byte g, byte b)
    {
        return r > 170 && g < 110 && b > 130;
    }

    private static bool IsInteriorPureMagenta(byte r, byte g, byte b)
    {
        return r > 210 && g < 60 && b > 180;
    }

    private static bool IsMagentaFringe(byte r, byte g, byte b)
    {
        int minRb = r < b ? r : b;
        return r > 120 && b > 90 && g < (minRb - 45);
    }

    public static void ChromaKeyTwoStage(string inputPath, string outputPath)
    {
        using (Bitmap src = new Bitmap(inputPath))
        using (Bitmap bmp = new Bitmap(src.Width, src.Height, PixelFormat.Format32bppArgb))
        {
            using (Graphics g = Graphics.FromImage(bmp)) { g.DrawImage(src, 0, 0, src.Width, src.Height); }
            int w = bmp.Width, h = bmp.Height;
            BitmapData data;
            byte[] buf = LockReadWrite(bmp, out data);
            int stride = Math.Abs(data.Stride);

            bool[] cleared = new bool[w * h];
            Queue<int> queue = new Queue<int>();

            Action<int, int> tryEnqueueBorder = (x, y) =>
            {
                int idx = y * w + x;
                if (cleared[idx]) return;
                int p = y * stride + x * 4;
                byte b = buf[p], gCh = buf[p + 1], r = buf[p + 2], a = buf[p + 3];
                if (a == 0 || IsBorderMagenta(r, gCh, b))
                {
                    cleared[idx] = true;
                    queue.Enqueue(idx);
                }
            };

            for (int x = 0; x < w; x++) { tryEnqueueBorder(x, 0); tryEnqueueBorder(x, h - 1); }
            for (int y = 0; y < h; y++) { tryEnqueueBorder(0, y); tryEnqueueBorder(w - 1, y); }

            int[] dx4 = { 1, -1, 0, 0 };
            int[] dy4 = { 0, 0, 1, -1 };

            while (queue.Count > 0)
            {
                int cur = queue.Dequeue();
                int cx = cur % w, cy = cur / w;
                for (int d = 0; d < 4; d++)
                {
                    int nx = cx + dx4[d], ny = cy + dy4[d];
                    if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
                    int nIdx = ny * w + nx;
                    if (cleared[nIdx]) continue;
                    int p = ny * stride + nx * 4;
                    if (buf[p + 3] == 0 || IsBorderMagenta(buf[p + 2], buf[p + 1], buf[p]))
                    {
                        cleared[nIdx] = true;
                        queue.Enqueue(nIdx);
                    }
                }
            }

            // Stage 2: enclosed interior pure-magenta pockets
            for (int y = 0; y < h; y++)
            {
                for (int x = 0; x < w; x++)
                {
                    int idx = y * w + x;
                    if (cleared[idx]) continue;
                    int p = y * stride + x * 4;
                    if (buf[p + 3] > 0 && IsInteriorPureMagenta(buf[p + 2], buf[p + 1], buf[p]))
                    {
                        cleared[idx] = true;
                    }
                }
            }

            // 1px fringe cleanup adjacent to any cleared background pixel
            bool[] fringe = new bool[w * h];
            for (int y = 0; y < h; y++)
            {
                for (int x = 0; x < w; x++)
                {
                    int idx = y * w + x;
                    if (cleared[idx]) continue;
                    int p = y * stride + x * 4;
                    if (!IsMagentaFringe(buf[p + 2], buf[p + 1], buf[p])) continue;
                    for (int dy = -1; dy <= 1; dy++)
                    {
                        for (int dx = -1; dx <= 1; dx++)
                        {
                            int nx = x + dx, ny = y + dy;
                            if (nx >= 0 && nx < w && ny >= 0 && ny < h && cleared[ny * w + nx])
                            {
                                fringe[idx] = true;
                            }
                        }
                    }
                }
            }

            for (int i = 0; i < w * h; i++)
            {
                if (cleared[i] || fringe[i])
                {
                    int p = (i / w) * stride + (i % w) * 4;
                    buf[p] = 0; buf[p + 1] = 0; buf[p + 2] = 0; buf[p + 3] = 0;
                }
            }

            UnlockWrite(bmp, data, buf);
            bmp.Save(outputPath, ImageFormat.Png);
        }
    }

    public static void CropPadFor64(string inputPath, string outputPath, Rectangle? sliceRect, bool flipHorizontal)
    {
        using (Bitmap full = new Bitmap(inputPath))
        {
            Rectangle region = sliceRect ?? new Rectangle(0, 0, full.Width, full.Height);
            using (Bitmap sub = full.Clone(region, PixelFormat.Format32bppArgb))
            {
                if (flipHorizontal) sub.RotateFlip(RotateFlipType.RotateNoneFlipX);

                BitmapData data;
                byte[] buf = LockReadWrite(sub, out data);
                int stride = Math.Abs(data.Stride);
                int minX = sub.Width, maxX = -1, minY = sub.Height, maxY = -1;

                for (int y = 0; y < sub.Height; y++)
                {
                    for (int x = 0; x < sub.Width; x++)
                    {
                        if (buf[y * stride + x * 4 + 3] > 16)
                        {
                            if (x < minX) minX = x;
                            if (x > maxX) maxX = x;
                            if (y < minY) minY = y;
                            if (y > maxY) maxY = y;
                        }
                    }
                }
                sub.UnlockBits(data);
                if (maxX < minX) throw new InvalidOperationException("No opaque pixels found in slice: " + inputPath);

                int cropW = maxX - minX + 1;
                int cropH = maxY - minY + 1;
                // Target max content span = 59/64 of canvas so top >= y=2 and feet land at y=61 (2px bottom margin: rows 62..63 transparent)
                int contentSpan = Math.Max(cropW, cropH);
                int canvasSize = (int)Math.Ceiling(contentSpan * (64.0 / 59.0));
                int bottomMargin = (int)Math.Round(canvasSize * (2.0 / 64.0));
                int destX = (canvasSize - cropW) / 2;
                int destY = canvasSize - bottomMargin - cropH;

                using (Bitmap outBmp = new Bitmap(canvasSize, canvasSize, PixelFormat.Format32bppArgb))
                using (Graphics g = Graphics.FromImage(outBmp))
                {
                    g.Clear(Color.Transparent);
                    g.InterpolationMode = InterpolationMode.NearestNeighbor;
                    g.PixelOffsetMode = PixelOffsetMode.Half;
                    g.DrawImage(sub, new Rectangle(destX, destY, cropW, cropH), new Rectangle(minX, minY, cropW, cropH), GraphicsUnit.Pixel);
                    outBmp.Save(outputPath, ImageFormat.Png);
                }
            }
        }
    }

    private static double RedmeanDistanceSq(byte r1, byte g1, byte b1, byte r2, byte g2, byte b2)
    {
        double rMean = (r1 + r2) * 0.5;
        double dr = r1 - r2, dg = g1 - g2, db = b1 - b2;
        return (2.0 + rMean / 256.0) * dr * dr + 4.0 * dg * dg + (2.0 + (255.0 - rMean) / 256.0) * db * db;
    }

    public static void LockPaletteToReference(string framePath, string referenceIdlePath, string outputPath)
    {
        List<Color> palette = new List<Color>();
        HashSet<int> seen = new HashSet<int>();

        using (Bitmap refBmp = new Bitmap(referenceIdlePath))
        {
            for (int y = 0; y < refBmp.Height; y++)
            {
                for (int x = 0; x < refBmp.Width; x++)
                {
                    Color c = refBmp.GetPixel(x, y);
                    if (c.A >= 128)
                    {
                        int key = (c.R << 16) | (c.G << 8) | c.B;
                        if (seen.Add(key)) palette.Add(Color.FromArgb(255, c.R, c.G, c.B));
                    }
                }
            }
        }

        using (Bitmap src = new Bitmap(framePath))
        using (Bitmap dst = new Bitmap(src.Width, src.Height, PixelFormat.Format32bppArgb))
        {
            for (int y = 0; y < src.Height; y++)
            {
                for (int x = 0; x < src.Width; x++)
                {
                    Color c = src.GetPixel(x, y);
                    if (c.A < 128)
                    {
                        dst.SetPixel(x, y, Color.FromArgb(0, 0, 0, 0));
                        continue;
                    }
                    Color best = palette[0];
                    double bestDist = double.MaxValue;
                    for (int i = 0; i < palette.Count; i++)
                    {
                        Color p = palette[i];
                        double d = RedmeanDistanceSq(c.R, c.G, c.B, p.R, p.G, p.B);
                        if (d < bestDist) { bestDist = d; best = p; }
                    }
                    dst.SetPixel(x, y, best);
                }
            }
            dst.Save(outputPath, ImageFormat.Png);
        }
    }

    public static int RemoveStrayIslands(string pngPath, int maxIslandPixels, int edgeMargin)
    {
        int removedCount = 0;
        string tmpPath = pngPath + ".tmp.png";
        using (Bitmap src = new Bitmap(pngPath))
        using (Bitmap bmp = new Bitmap(src.Width, src.Height, PixelFormat.Format32bppArgb))
        {
            using (Graphics g = Graphics.FromImage(bmp)) { g.DrawImage(src, 0, 0, src.Width, src.Height); }
            int w = bmp.Width, h = bmp.Height;
            bool[] visited = new bool[w * h];

            for (int y = 0; y < h; y++)
            {
                for (int x = 0; x < w; x++)
                {
                    int start = y * w + x;
                    if (visited[start] || bmp.GetPixel(x, y).A == 0) continue;

                    List<Point> component = new List<Point>();
                    Queue<Point> q = new Queue<Point>();
                    q.Enqueue(new Point(x, y));
                    visited[start] = true;
                    bool touchesBorderZone = false;

                    while (q.Count > 0)
                    {
                        Point pt = q.Dequeue();
                        component.Add(pt);
                        if (pt.X < edgeMargin || pt.X >= w - edgeMargin || pt.Y < edgeMargin || pt.Y >= h - edgeMargin)
                        {
                            touchesBorderZone = true;
                        }
                        for (int dy = -1; dy <= 1; dy++)
                        {
                            for (int dx = -1; dx <= 1; dx++)
                            {
                                int nx = pt.X + dx, ny = pt.Y + dy;
                                if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
                                int nIdx = ny * w + nx;
                                if (!visited[nIdx] && bmp.GetPixel(nx, ny).A > 0)
                                {
                                    visited[nIdx] = true;
                                    q.Enqueue(new Point(nx, ny));
                                }
                            }
                        }
                    }

                    if (touchesBorderZone && component.Count <= maxIslandPixels)
                    {
                        foreach (Point pt in component) bmp.SetPixel(pt.X, pt.Y, Color.FromArgb(0, 0, 0, 0));
                        removedCount += component.Count;
                    }
                }
            }
            bmp.Save(tmpPath, ImageFormat.Png);
        }
        File.Copy(tmpPath, pngPath, true);
        File.Delete(tmpPath);
        return removedCount;
    }

    public static void RenderPreviewStrip(string[] framePaths, string outputPath, int scale)
    {
        int cell = 64 * scale;
        int pad = 16;
        int width = framePaths.Length * (cell + pad) + pad;
        int height = cell + pad * 2;
        using (Bitmap sheet = new Bitmap(width, height, PixelFormat.Format32bppArgb))
        using (Graphics g = Graphics.FromImage(sheet))
        using (Pen baselinePen = new Pen(Color.FromArgb(90, 255, 90, 90), 1))
        {
            g.Clear(Color.FromArgb(255, 0x14, 0x17, 0x1f)); // #14171f game background
            g.InterpolationMode = InterpolationMode.NearestNeighbor;
            g.PixelOffsetMode = PixelOffsetMode.Half;
            for (int i = 0; i < framePaths.Length; i++)
            {
                int ox = pad + i * (cell + pad);
                int oy = pad;
                using (Bitmap frame = new Bitmap(framePaths[i]))
                {
                    g.DrawImage(frame, new Rectangle(ox, oy, cell, cell));
                }
                int footY = oy + 62 * scale; // bottom of row y=61
                g.DrawLine(baselinePen, ox, footY, ox + cell, footY);
            }
            sheet.Save(outputPath, ImageFormat.Png);
        }
    }

    public static void RenderTilePreview2x2(string tilePath, string outputPath, int scale)
    {
        int cell = 64 * scale;
        using (Bitmap tile = new Bitmap(tilePath))
        using (Bitmap sheet = new Bitmap(cell * 2, cell * 2, PixelFormat.Format32bppArgb))
        using (Graphics g = Graphics.FromImage(sheet))
        {
            g.InterpolationMode = InterpolationMode.NearestNeighbor;
            g.PixelOffsetMode = PixelOffsetMode.Half;
            for (int ty = 0; ty < 2; ty++)
                for (int tx = 0; tx < 2; tx++)
                    g.DrawImage(tile, new Rectangle(tx * cell, ty * cell, cell, cell));
            sheet.Save(outputPath, ImageFormat.Png);
        }
    }
}
"@
```

---

## 3. End-to-End Single-Frame or Multi-Frame Invocation Pattern

```powershell
# 1. Chroma-key + tight-crop/pad to y=61 baseline
[SpritePipeline]::ChromaKeyTwoStage("scratch/sprite-convert/raw_pose.png", "scratch/sprite-convert/keyed_pose.png")
[SpritePipeline]::CropPadFor64("scratch/sprite-convert/keyed_pose.png", "scratch/sprite-convert/prep_pose.png", $null, $false)

# 2. Convert into a fresh per-frame output folder (avoids hashed filename collisions)
$outDir = "scratch/sprite-convert/out_pose"
if (Test-Path $outDir) { Remove-Item -Recurse -Force $outDir }
& "C:\Users\johng\.local\bin\ngensprite.exe" convert "scratch/sprite-convert/prep_pose.png" -s 64x64 --colors 16 --transparent -o $outDir
$converted = (Get-ChildItem "$outDir/*.png" | Select-Object -First 1).FullName

# 3. Lock palette to character idle.png + scrub edge bleed islands
[SpritePipeline]::LockPaletteToReference($converted, "src/characters/cowen/idle.png", "scratch/sprite-convert/locked_pose.png")
[SpritePipeline]::RemoveStrayIslands("scratch/sprite-convert/locked_pose.png", 6, 4) | Out-Null

# 4. Generate 6x preview on #14171f (with red y=61 foot baseline guide) and inspect via read_file
[SpritePipeline]::RenderPreviewStrip(@("src/characters/cowen/idle.png", "scratch/sprite-convert/locked_pose.png"), "scratch/sprite-convert/preview.png", 6)
```

---

## 4. Column-Valley Splitting for Horizontal Multi-Pose Sheets

When a single `.webp` sheet holds `N` side-by-side poses, inspect vertical alpha-column counts after `ChromaKeyTwoStage` and cut at the zero-alpha (or minimum-alpha) column valleys between poses before passing each `System.Drawing.Rectangle(x, 0, width, height)` into `[SpritePipeline]::CropPadFor64(keyedSheet, prepPath, $rect, $flip)`.
