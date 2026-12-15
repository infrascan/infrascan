/**
 * Rebuilds the AWS icon spritesheet in presets/aws from icons.manifest.json, which names each icon and where it is
 * downloaded from. Run it with `pnpm run build:icons` after changing the manifest; the output is committed.
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
// eslint-disable-next-line import/no-extraneous-dependencies -- a build script, never shipped
import { readManifest, writeSpritesheet } from "@infrascan/spritesheet";

const preset = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "presets",
  "aws",
);
const sprites = await readManifest(join(preset, "icons.manifest.json"));
const written = await writeSpritesheet(sprites, join(preset, "icons"), {
  size: 96,
  padding: 4,
});
const { size } = written.sheet.data.meta;
console.log(
  `Wrote ${sprites.length} icons to ${written.image} (${size.w}x${size.h})`,
);
