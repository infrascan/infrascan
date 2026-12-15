import { readFile, readdir, stat, writeFile, mkdir } from "node:fs/promises";
import { basename, dirname, extname, join, resolve } from "node:path";
import sharp from "sharp";
import { packFrames, type Frame } from "./pack";

export { packFrames } from "./pack";
export type { Frame, Packing, Size } from "./pack";

/**
 * Spritesheet data in the TexturePacker "JSON hash" layout, which `@infrascan/graph-renderer` and many other tools
 * read.
 */
export interface SpritesheetData {
  frames: Record<string, { frame: Frame }>;
  meta: {
    app: string;
    /** File name of the image, to be found beside this data. */
    image: string;
    format: "RGBA8888";
    size: { w: number; h: number };
    scale: number;
  };
}

export interface SpriteInput {
  /** The name the sprite is looked up by. */
  name: string;
  /** A file path, an `http(s)` URL, or the image itself. SVG and the common raster formats are read. */
  source: string | Buffer;
}

export interface BuildOptions {
  /**
   * Fit every sprite inside a square of this many pixels, centred, keeping its proportions. Without it, sprites keep
   * their own size.
   */
  size?: number;
  /** Clear pixels kept around each sprite, so neighbours do not bleed in when the sheet is drawn smaller. Default: 4. */
  padding?: number;
  /** Widest the sheet may be. Default: whatever makes it roughly square. */
  maxWidth?: number;
  /** File name recorded in the data as the image. Default: `spritesheet.png`. */
  imageName?: string;
  format?: "png" | "webp";
}

export interface Spritesheet {
  image: Buffer;
  data: SpritesheetData;
}

const IMAGE_EXTENSIONS = new Set([
  ".svg",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".avif",
]);

async function read(source: string | Buffer): Promise<Buffer> {
  if (typeof source !== "string") {
    return source;
  }
  if (/^https?:\/\//.test(source)) {
    const response = await fetch(source);
    if (!response.ok) {
      throw new Error(`Could not download ${source}: ${response.status}`);
    }
    return Buffer.from(await response.arrayBuffer());
  }
  return readFile(source);
}

/**
 * Draws one sprite at its final size. An SVG is drawn from its outlines at that size, not scaled up from the small
 * size it declares, so it stays sharp.
 */
async function rasterise(
  input: SpriteInput,
  size: number | undefined,
): Promise<{ pixels: Buffer; w: number; h: number }> {
  let bytes: Buffer;
  try {
    bytes = await read(input.source);
  } catch (error) {
    throw new Error(
      `Could not read the sprite ${input.name}: ${(error as Error).message}`,
    );
  }
  try {
    let image = sharp(bytes);
    const metadata = await image.metadata();
    if (metadata.format === "svg" && size != null) {
      const largest = Math.max(metadata.width ?? size, metadata.height ?? size);
      const density = Math.min(2400, Math.ceil((72 * size) / largest) + 1);
      image = sharp(bytes, { density: Math.max(72, density) });
    }
    if (size != null) {
      image = image.resize(size, size, {
        fit: "contain",
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      });
    }
    const { data, info } = await image
      .ensureAlpha()
      .png()
      .toBuffer({ resolveWithObject: true });
    return { pixels: data, w: info.width, h: info.height };
  } catch (error) {
    throw new Error(
      `Could not draw the sprite ${input.name}: ${(error as Error).message}`,
    );
  }
}

/**
 * Builds a spritesheet: one image holding every sprite, and the data saying where each one is.
 */
export async function buildSpritesheet(
  inputs: SpriteInput[],
  options: BuildOptions = {},
): Promise<Spritesheet> {
  if (inputs.length === 0) {
    throw new Error("There are no sprites to build a spritesheet from.");
  }
  const names = new Set<string>();
  inputs.forEach((input) => {
    if (names.has(input.name)) {
      throw new Error(
        `Two sprites are named ${input.name}. Each needs its own name.`,
      );
    }
    names.add(input.name);
  });

  const format = options.format ?? "png";
  const sprites = await Promise.all(
    inputs.map((input) => rasterise(input, options.size)),
  );
  const packing = packFrames(sprites, options.padding ?? 4, options.maxWidth);
  const sheet = sharp({
    create: {
      width: packing.width,
      height: packing.height,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  }).composite(
    sprites.map((sprite, index) => ({
      input: sprite.pixels,
      left: packing.frames[index].x,
      top: packing.frames[index].y,
    })),
  );
  const image =
    format === "webp"
      ? await sheet.webp({ lossless: true }).toBuffer()
      : await sheet.png({ compressionLevel: 9 }).toBuffer();

  // Frames are listed by name so that the data reads the same however the inputs were ordered.
  const frames: SpritesheetData["frames"] = {};
  inputs
    .map((input, index) => ({ name: input.name, frame: packing.frames[index] }))
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .forEach(({ name, frame }) => {
      frames[name] = { frame };
    });
  return {
    image,
    data: {
      frames,
      meta: {
        app: "@infrascan/spritesheet",
        image: options.imageName ?? `spritesheet.${format}`,
        format: "RGBA8888",
        size: { w: packing.width, h: packing.height },
        scale: 1,
      },
    },
  };
}

/**
 * Finds the sprites in a list of image files and directories. Each sprite is named after its file, without the
 * extension. Directories are searched one level deep, and files that are not images are passed over.
 */
export async function collectSprites(paths: string[]): Promise<SpriteInput[]> {
  const found: SpriteInput[] = [];
  const add = (file: string) => {
    found.push({ name: basename(file, extname(file)), source: file });
  };
  await paths.reduce(async (earlier, path) => {
    await earlier;
    const info = await stat(path);
    if (!info.isDirectory()) {
      add(path);
      return;
    }
    const entries = await readdir(path);
    entries
      .filter((entry) => IMAGE_EXTENSIONS.has(extname(entry).toLowerCase()))
      .sort()
      .forEach((entry) => add(join(path, entry)));
  }, Promise.resolve());
  return found;
}

/**
 * Reads a manifest: a JSON object of sprite names to the file or URL each is drawn from. Files are found relative
 * to the manifest.
 */
export async function readManifest(path: string): Promise<SpriteInput[]> {
  const manifest = JSON.parse(await readFile(path, "utf8")) as unknown;
  if (
    manifest == null ||
    typeof manifest !== "object" ||
    Array.isArray(manifest)
  ) {
    throw new Error(
      `${path} is not a manifest: it should hold an object of names to image paths or URLs.`,
    );
  }
  return Object.entries(manifest as Record<string, unknown>).map(
    ([name, source]) => {
      if (typeof source !== "string") {
        throw new Error(
          `In ${path}, ${name} should be a path or URL, in quotes.`,
        );
      }
      return {
        name,
        source: /^https?:\/\//.test(source)
          ? source
          : resolve(dirname(path), source),
      };
    },
  );
}

/**
 * Writes a spritesheet as two files side by side: `<output>.png` (or `.webp`) and `<output>.json`.
 */
export async function writeSpritesheet(
  inputs: SpriteInput[],
  output: string,
  options: BuildOptions = {},
): Promise<{ image: string; data: string; sheet: Spritesheet }> {
  const format = options.format ?? "png";
  const base = output.replace(/\.(png|webp|json)$/i, "");
  const imagePath = `${base}.${format}`;
  const dataPath = `${base}.json`;
  const sheet = await buildSpritesheet(inputs, {
    ...options,
    imageName: options.imageName ?? basename(imagePath),
  });
  await mkdir(dirname(resolve(imagePath)), { recursive: true });
  await writeFile(imagePath, sheet.image);
  await writeFile(dataPath, `${JSON.stringify(sheet.data, null, 2)}\n`);
  return { image: imagePath, data: dataPath, sheet };
}
