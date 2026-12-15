#!/usr/bin/env node
import { parseArgs } from "node:util";
import {
  collectSprites,
  readManifest,
  writeSpritesheet,
  type SpriteInput,
} from "./index";

const HELP = `Build a spritesheet: one image holding a set of icons, and a JSON file saying where each one is.

Usage:
  infrascan-spritesheet [options] <image or directory>...

Each sprite is named after its file, without the extension. SVG, PNG, JPEG, WebP, GIF and AVIF files are read.

Options:
  -o, --out <path>       Where to write, without an extension: <path>.png and <path>.json. Default: ./spritesheet
  -s, --size <pixels>    Fit every sprite inside a square of this size. Default: sprites keep their own size
  -p, --padding <pixels> Clear space kept around each sprite. Default: 4
  -m, --manifest <file>  A JSON object of sprite names to image paths or URLs, read as well as any inputs given.
                         Paths are found relative to the manifest
      --max-width <px>   Widest the image may be. Default: whatever makes it roughly square
      --format <format>  png or webp. Default: png
  -h, --help             Show this help

Examples:
  infrascan-spritesheet ./icons --size 96 --out ./public/icons
  infrascan-spritesheet --manifest icons.json --size 64 --out dist/sprites
`;

function wholeNumber(value: string | undefined, option: string) {
  if (value == null) {
    return undefined;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(
      `--${option} takes a whole number of pixels, not ${value}.`,
    );
  }
  return parsed;
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: "string", short: "o", default: "./spritesheet" },
      size: { type: "string", short: "s" },
      padding: { type: "string", short: "p" },
      manifest: { type: "string", short: "m" },
      "max-width": { type: "string" },
      format: { type: "string", default: "png" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) {
    console.log(HELP);
    return;
  }
  if (values.format !== "png" && values.format !== "webp") {
    throw new Error(`--format is png or webp, not ${values.format}.`);
  }
  const inputs: SpriteInput[] = [];
  if (values.manifest != null) {
    inputs.push(...(await readManifest(values.manifest)));
  }
  inputs.push(...(await collectSprites(positionals)));
  if (inputs.length === 0) {
    throw new Error(
      "No images were given. Pass image files, a directory of them, or --manifest. See --help.",
    );
  }
  const written = await writeSpritesheet(inputs, values.out as string, {
    size: wholeNumber(values.size, "size"),
    padding: wholeNumber(values.padding, "padding"),
    maxWidth: wholeNumber(values["max-width"], "max-width"),
    format: values.format,
  });
  const { size } = written.sheet.data.meta;
  console.log(
    `Wrote ${inputs.length} sprites to ${written.image} (${size.w}x${size.h}) and ${written.data}`,
  );
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
