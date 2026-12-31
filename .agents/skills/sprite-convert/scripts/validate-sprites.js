#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const EXPECTED_DIMENSION = 64;
const MAXIMUM_OPAQUE_COLORS = 16;
const EXPECTED_BIT_DEPTH = 8;
const EXPECTED_COLOR_TYPE_RGBA = 6;
const MINIMUM_FOOT_ROW = 59;
const MAXIMUM_FOOT_ROW = 62;

function print_usage() {
  process.stderr.write(
    [
      "Usage: node .agents/skills/sprite-convert/scripts/validate-sprites.js [options]",
      "",
      "Options:",
      "  --target <path>     File or directory to validate (defaults to src/characters and src/world)",
      "  --strict-palette    Treat palette drift vs sibling idle.png as an error (exit 1)",
      "  --summary           Omit per-file color arrays for compact JSON output",
      "  --format <type>     Output format: json (default) or text",
      "  --help              Show this help message",
      "",
    ].join("\n"),
  );
}

function parse_arguments(argument_list) {
  const options = {
    targets: [],
    is_strict_palette: false,
    is_summary: false,
    format: "json",
    is_help: false,
  };

  for (let index = 0; index < argument_list.length; index += 1) {
    const token = argument_list[index];
    if (token === "--help" || token === "-h") {
      options.is_help = true;
    } else if (token === "--strict-palette") {
      options.is_strict_palette = true;
    } else if (token === "--summary") {
      options.is_summary = true;
    } else if (token === "--target") {
      const value = argument_list[index + 1];
      if (!value || value.startsWith("--")) {
        throw new Error("Missing path argument after --target");
      }
      options.targets.push(value);
      index += 1;
    } else if (token === "--format") {
      const value = argument_list[index + 1];
      if (value !== "json" && value !== "text") {
        throw new Error(`Unsupported --format value: ${value ?? "(missing)"}`);
      }
      options.format = value;
      index += 1;
    } else {
      throw new Error(`Unknown CLI argument: ${token}`);
    }
  }

  return options;
}

function collect_png_files(target_path) {
  const resolved = path.resolve(process.cwd(), target_path);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Target path does not exist: ${target_path}`);
  }
  const stat = fs.statSync(resolved);
  if (stat.isFile()) {
    return resolved.toLowerCase().endsWith(".png") ? [resolved] : [];
  }

  const collected = [];
  for (const entry of fs.readdirSync(resolved, { withFileTypes: true })) {
    const child_path = path.join(resolved, entry.name);
    if (entry.isDirectory()) {
      collected.push(...collect_png_files(child_path));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".png")) {
      collected.push(child_path);
    }
  }
  return collected.sort();
}

function paeth_predictor(left, above, upper_left) {
  const initial = left + above - upper_left;
  const distance_left = Math.abs(initial - left);
  const distance_above = Math.abs(initial - above);
  const distance_upper_left = Math.abs(initial - upper_left);
  if (distance_left <= distance_above && distance_left <= distance_upper_left) {
    return left;
  }
  return distance_above <= distance_upper_left ? above : upper_left;
}

function decode_png_pixels(file_path) {
  const buffer = fs.readFileSync(file_path);
  const png_signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let index = 0; index < png_signature.length; index += 1) {
    if (buffer[index] !== png_signature[index]) {
      throw new Error("Invalid PNG file signature");
    }
  }

  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  const bit_depth = buffer[24];
  const color_type = buffer[25];

  const compressed_chunks = [];
  let offset = 8;
  while (offset < buffer.length) {
    const chunk_length = buffer.readUInt32BE(offset);
    const chunk_type = buffer.toString("ascii", offset + 4, offset + 8);
    const chunk_data = buffer.subarray(offset + 8, offset + 8 + chunk_length);
    if (chunk_type === "IDAT") {
      compressed_chunks.push(chunk_data);
    }
    if (chunk_type === "IEND") {
      break;
    }
    offset += 12 + chunk_length;
  }

  let pixels = null;
  if (bit_depth === EXPECTED_BIT_DEPTH && (color_type === 6 || color_type === 2)) {
    const raw_scanlines = zlib.inflateSync(Buffer.concat(compressed_chunks));
    const bytes_per_pixel = color_type === 6 ? 4 : 3;
    const stride = width * bytes_per_pixel;
    pixels = Buffer.alloc(height * stride);

    for (let row = 0; row < height; row += 1) {
      const filter_type = raw_scanlines[row * (stride + 1)];
      const input_row_offset = row * (stride + 1) + 1;
      const output_row_offset = row * stride;

      for (let byte_index = 0; byte_index < stride; byte_index += 1) {
        const raw_byte = raw_scanlines[input_row_offset + byte_index];
        const left = byte_index >= bytes_per_pixel ? pixels[output_row_offset + byte_index - bytes_per_pixel] : 0;
        const above = row > 0 ? pixels[output_row_offset - stride + byte_index] : 0;
        const upper_left = row > 0 && byte_index >= bytes_per_pixel ? pixels[output_row_offset - stride + byte_index - bytes_per_pixel] : 0;

        let reconstructed = raw_byte;
        if (filter_type === 1) {
          reconstructed = (raw_byte + left) & 0xff;
        } else if (filter_type === 2) {
          reconstructed = (raw_byte + above) & 0xff;
        } else if (filter_type === 3) {
          reconstructed = (raw_byte + ((left + above) >> 1)) & 0xff;
        } else if (filter_type === 4) {
          reconstructed = (raw_byte + paeth_predictor(left, above, upper_left)) & 0xff;
        }
        pixels[output_row_offset + byte_index] = reconstructed;
      }
    }
  }

  return { width, height, bit_depth, color_type, pixels };
}

function inspect_sprite(file_path) {
  const relative_path = path.relative(process.cwd(), file_path).replace(/\\/g, "/");
  const normalized_lower = relative_path.toLowerCase();
  const is_world_tile = normalized_lower.startsWith("src/world/") || normalized_lower.includes("/world/");
  const decoded = decode_png_pixels(file_path);

  const errors = [];
  const warnings = [];

  if (decoded.width !== EXPECTED_DIMENSION || decoded.height !== EXPECTED_DIMENSION) {
    errors.push(`Expected ${EXPECTED_DIMENSION}x${EXPECTED_DIMENSION} dimensions, found ${decoded.width}x${decoded.height}`);
  }
  if (decoded.bit_depth !== EXPECTED_BIT_DEPTH || decoded.color_type !== EXPECTED_COLOR_TYPE_RGBA) {
    errors.push(`Expected 8-bit Truecolor RGBA (bitDepth=8, colorType=6), found bitDepth=${decoded.bit_depth}, colorType=${decoded.color_type}`);
  }

  const opaque_colors = new Set();
  let semi_transparent_pixels = 0;
  let transparent_pixels = 0;
  let magenta_leak_pixels = 0;
  let minimum_x = decoded.width;
  let maximum_x = -1;
  let minimum_y = decoded.height;
  let maximum_y = -1;

  if (decoded.pixels) {
    const bytes_per_pixel = decoded.color_type === 6 ? 4 : 3;
    const stride = decoded.width * bytes_per_pixel;

    for (let y = 0; y < decoded.height; y += 1) {
      for (let x = 0; x < decoded.width; x += 1) {
        const pixel_offset = y * stride + x * bytes_per_pixel;
        const red = decoded.pixels[pixel_offset];
        const green = decoded.pixels[pixel_offset + 1];
        const blue = decoded.pixels[pixel_offset + 2];
        const alpha = bytes_per_pixel === 4 ? decoded.pixels[pixel_offset + 3] : 255;

        if (alpha === 0) {
          transparent_pixels += 1;
          continue;
        }
        if (alpha !== 255) {
          semi_transparent_pixels += 1;
        }

        const hex_color = `#${red.toString(16).padStart(2, "0")}${green.toString(16).padStart(2, "0")}${blue.toString(16).padStart(2, "0")}`;
        opaque_colors.add(hex_color);

        if (x < minimum_x) minimum_x = x;
        if (x > maximum_x) maximum_x = x;
        if (y < minimum_y) minimum_y = y;
        if (y > maximum_y) maximum_y = y;

        if (red > 180 && green < 70 && blue > 150) {
          magenta_leak_pixels += 1;
        }
      }
    }
  }

  if (opaque_colors.size > MAXIMUM_OPAQUE_COLORS) {
    errors.push(`Opaque color count ${opaque_colors.size} exceeds maximum ${MAXIMUM_OPAQUE_COLORS}`);
  }
  if (semi_transparent_pixels > 0) {
    errors.push(`Found ${semi_transparent_pixels} non-binary semi-transparent pixels (alpha must be strictly 0 or 255)`);
  }
  if (magenta_leak_pixels > 0) {
    errors.push(`Found ${magenta_leak_pixels} pure-magenta background leak pixels (r > 180, g < 70, b > 150)`);
  }

  if (is_world_tile) {
    if (transparent_pixels > 0) {
      errors.push(`World tile must be 100% opaque full-bleed, found ${transparent_pixels} transparent pixels`);
    }
  } else if (maximum_y >= 0) {
    if (maximum_y < MINIMUM_FOOT_ROW || maximum_y > MAXIMUM_FOOT_ROW) {
      errors.push(`Character foot baseline maxY=${maximum_y} outside expected [${MINIMUM_FOOT_ROW}..${MAXIMUM_FOOT_ROW}] for anchor.y = 61/64`);
    }
  } else {
    errors.push("Sprite is completely transparent");
  }

  return {
    file: relative_path,
    directory: path.dirname(file_path),
    kind: is_world_tile ? "world_tile" : "character_sprite",
    dimensions: `${decoded.width}x${decoded.height}`,
    opaque_color_count: opaque_colors.size,
    semi_transparent_pixels,
    magenta_leak_pixels,
    bounding_box: maximum_x >= 0 ? { minimum_x, maximum_x, minimum_y, maximum_y } : null,
    palette: [...opaque_colors].sort(),
    drifted_colors_from_idle: 0,
    errors,
    warnings,
  };
}

function main() {
  let options;
  try {
    options = parse_arguments(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`Error: ${error.message}\n\n`);
    print_usage();
    process.exit(2);
  }

  if (options.is_help) {
    print_usage();
    process.exit(0);
  }

  const target_roots = options.targets.length > 0 ? options.targets : ["src/characters", "src/world"];
  let png_files = [];
  try {
    for (const root of target_roots) {
      png_files.push(...collect_png_files(root));
    }
  } catch (error) {
    process.stderr.write(`Error: ${error.message}\n`);
    process.exit(2);
  }

  png_files = [...new Set(png_files)].sort();
  const reports = png_files.map(inspect_sprite);

  // Cross-check character frames against sibling idle.png palette when present
  const idle_palette_cache = new Map();
  for (const report of reports) {
    if (report.kind !== "character_sprite" || path.basename(report.file) === "idle.png") {
      continue;
    }
    const sibling_idle_path = path.join(report.directory, "idle.png");
    if (!fs.existsSync(sibling_idle_path)) {
      continue;
    }
    let idle_palette = idle_palette_cache.get(sibling_idle_path);
    if (!idle_palette) {
      idle_palette = new Set(inspect_sprite(sibling_idle_path).palette);
      idle_palette_cache.set(sibling_idle_path, idle_palette);
    }
    const drifted = report.palette.filter((hex) => !idle_palette.has(hex));
    report.drifted_colors_from_idle = drifted.length;
    if (drifted.length > 0) {
      const message = `${drifted.length} color(s) differ from sibling idle.png palette ([PF-005])`;
      if (options.is_strict_palette) {
        report.errors.push(message);
      } else {
        report.warnings.push(message);
      }
    }
  }

  const error_file_count = reports.filter((entry) => entry.errors.length > 0).length;
  const warning_file_count = reports.filter((entry) => entry.warnings.length > 0).length;
  const is_passing = error_file_count === 0;

  const output_payload = {
    summary: {
      checked_files: reports.length,
      passed_files: reports.length - error_file_count,
      failed_files: error_file_count,
      warning_files: warning_file_count,
      strict_palette: options.is_strict_palette,
      status: is_passing ? "pass" : "fail",
    },
    files: reports.map((entry) => {
      const compact = {
        file: entry.file,
        kind: entry.kind,
        dimensions: entry.dimensions,
        opaque_color_count: entry.opaque_color_count,
        bounding_box: entry.bounding_box,
        drifted_colors_from_idle: entry.drifted_colors_from_idle,
        errors: entry.errors,
        warnings: entry.warnings,
      };
      return options.is_summary ? compact : { ...compact, palette: entry.palette };
    }),
  };

  if (options.format === "json") {
    process.stdout.write(`${JSON.stringify(output_payload, null, 2)}\n`);
  } else {
    for (const entry of output_payload.files) {
      const badge = entry.errors.length > 0 ? "FAIL" : entry.warnings.length > 0 ? "WARN" : "PASS";
      process.stdout.write(`[${badge}] ${entry.file} (${entry.dimensions}, ${entry.opaque_color_count} colors, drift=${entry.drifted_colors_from_idle})\n`);
      for (const err of entry.errors) process.stdout.write(`  error: ${err}\n`);
      for (const warn of entry.warnings) process.stdout.write(`  warn:  ${warn}\n`);
    }
  }

  process.exit(is_passing ? 0 : 1);
}

main();
