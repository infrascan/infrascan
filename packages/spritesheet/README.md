# @infrascan/spritesheet

Builds a spritesheet from a set of icons: one image that holds them all, and a JSON file saying where each one is. `@infrascan/graph-renderer` draws node icons from spritesheets, so a graph with thousands of nodes loads one image and draws its icons in one call.

## Command line

```sh
npx @infrascan/spritesheet ./icons --size 96 --out ./public/icons
# Wrote 24 sprites to ./public/icons.png (404x604) and ./public/icons.json
```

Each sprite is named after its file, without the extension. SVG, PNG, JPEG, WebP, GIF and AVIF files are read. SVGs are drawn from their outlines at the size asked for, so they stay sharp.

| Option                | Meaning                                                                           | Default            |
| --------------------- | --------------------------------------------------------------------------------- | ------------------ |
| `-o, --out <path>`    | Where to write, without an extension: `<path>.png` and `<path>.json`              | `./spritesheet`    |
| `-s, --size <pixels>` | Fit every sprite inside a square of this size, centred, keeping its proportions   | sprites keep theirs |
| `-p, --padding <px>`  | Clear space kept around each sprite, so neighbours do not bleed in when drawn small | `4`                |
| `-m, --manifest <file>` | A JSON object of sprite names to image paths or URLs, read as well as any inputs | none               |
| `--max-width <px>`    | Widest the image may be                                                           | roughly square     |
| `--format <format>`   | `png` or `webp`                                                                   | `png`              |

A manifest names sprites yourself, and can take them from URLs. Paths are found relative to the manifest:

```json
{
  "lambda": "./aws/Arch_AWS-Lambda_32.svg",
  "queue": "https://example.com/icons/queue.svg"
}
```

## API

```ts
import { collectSprites, writeSpritesheet } from "@infrascan/spritesheet";

const sprites = await collectSprites(["./icons"]);
await writeSpritesheet(sprites, "./public/icons", { size: 96 });
```

`buildSpritesheet(sprites, options)` returns the image and data without writing them. `readManifest(path)` reads a manifest into sprites.

## Data format

The data is the TexturePacker "JSON hash" layout, which many other tools read and write:

```json
{
  "frames": {
    "lambda": { "frame": { "x": 4, "y": 4, "w": 96, "h": 96 } }
  },
  "meta": {
    "app": "@infrascan/spritesheet",
    "image": "icons.png",
    "format": "RGBA8888",
    "size": { "w": 404, "h": 604 },
    "scale": 1
  }
}
```
