import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import t from "tap";
import {
  buildSpritesheet,
  collectSprites,
  packFrames,
  readManifest,
  writeSpritesheet,
} from "./index";

function square(color: string, size = 32): Buffer {
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" fill="${color}"/></svg>`,
  );
}

async function pixel(image: Buffer, x: number, y: number): Promise<number[]> {
  const { data, info } = await sharp(image)
    .raw()
    .toBuffer({ resolveWithObject: true });
  const at = (y * info.width + x) * info.channels;
  return Array.from(data.subarray(at, at + 4));
}

t.test(
  "packFrames places every frame without overlap, inside the sheet",
  (t) => {
    const sizes = [
      { w: 40, h: 10 },
      { w: 16, h: 32 },
      { w: 16, h: 16 },
      { w: 64, h: 8 },
      { w: 5, h: 5 },
    ];
    const packing = packFrames(sizes, 2);
    packing.frames.forEach((frame, index) => {
      t.equal(frame.w, sizes[index].w);
      t.equal(frame.h, sizes[index].h);
      t.ok(frame.x >= 2 && frame.y >= 2, "padding is kept at the top left");
      t.ok(frame.x + frame.w + 2 <= packing.width, "fits across");
      t.ok(frame.y + frame.h + 2 <= packing.height, "fits down");
      packing.frames.slice(index + 1).forEach((other) => {
        const apart =
          frame.x + frame.w + 2 <= other.x ||
          other.x + other.w + 2 <= frame.x ||
          frame.y + frame.h + 2 <= other.y ||
          other.y + other.h + 2 <= frame.y;
        t.ok(apart, "frames keep the padding between them");
      });
    });
    t.end();
  },
);

t.test("packFrames keeps to maxWidth, and handles no frames", (t) => {
  const packing = packFrames(new Array(10).fill({ w: 10, h: 10 }), 0, 30);
  t.equal(packing.width, 30);
  t.equal(packing.height, 40);
  t.same(packFrames([]), { width: 0, height: 0, frames: [] });
  t.end();
});

t.test(
  "buildSpritesheet draws each sprite where the data says it is",
  async (t) => {
    const sheet = await buildSpritesheet(
      [
        { name: "red", source: square("#ff0000") },
        { name: "blue", source: square("#0000ff", 8) },
      ],
      { size: 24, padding: 3 },
    );
    const metadata = await sharp(sheet.image).metadata();
    t.equal(metadata.format, "png");
    t.same(sheet.data.meta.size, { w: metadata.width, h: metadata.height });
    t.same(Object.keys(sheet.data.frames), ["blue", "red"]);

    const red = sheet.data.frames.red.frame;
    const blue = sheet.data.frames.blue.frame;
    t.same([red.w, red.h, blue.w, blue.h], [24, 24, 24, 24]);
    t.same(await pixel(sheet.image, red.x + 12, red.y + 12), [255, 0, 0, 255]);
    t.same(
      await pixel(sheet.image, blue.x + 12, blue.y + 12),
      [0, 0, 255, 255],
    );
    t.same(await pixel(sheet.image, 0, 0), [0, 0, 0, 0], "padding is clear");
  },
);

t.test("buildSpritesheet keeps natural sizes without a size", async (t) => {
  const sheet = await buildSpritesheet([
    { name: "big", source: square("#00ff00", 40) },
    { name: "small", source: square("#00ff00", 10) },
  ]);
  t.match(sheet.data.frames.big.frame, { w: 40, h: 40 });
  t.match(sheet.data.frames.small.frame, { w: 10, h: 10 });
});

t.test(
  "buildSpritesheet refuses repeated names and unreadable sprites",
  async (t) => {
    await t.rejects(
      buildSpritesheet([
        { name: "a", source: square("red") },
        { name: "a", source: square("blue") },
      ]),
      /Two sprites are named a/,
    );
    await t.rejects(
      buildSpritesheet([
        { name: "broken", source: Buffer.from("not an image") },
      ]),
      /Could not draw the sprite broken/,
    );
    await t.rejects(buildSpritesheet([]), /no sprites/);
  },
);

t.test(
  "sprites are collected from files, directories and manifests",
  async (t) => {
    const directory = mkdtempSync(join(tmpdir(), "spritesheet-test-"));
    writeFileSync(join(directory, "queue.svg"), square("#ff00ff"));
    writeFileSync(join(directory, "bucket.svg"), square("#00ffff"));
    writeFileSync(join(directory, "notes.txt"), "not an image");
    writeFileSync(
      join(directory, "manifest.json"),
      JSON.stringify({ "s3-bucket": "bucket.svg" }),
    );

    const collected = await collectSprites([directory]);
    t.same(
      collected.map((sprite) => sprite.name),
      ["bucket", "queue"],
    );
    const listed = await readManifest(join(directory, "manifest.json"));
    t.same(listed, [
      { name: "s3-bucket", source: join(directory, "bucket.svg") },
    ]);

    const written = await writeSpritesheet(
      [...collected, ...listed],
      join(directory, "out", "icons"),
      { size: 16 },
    );
    const data = JSON.parse(readFileSync(written.data, "utf8"));
    t.equal(data.meta.image, "icons.png");
    t.same(Object.keys(data.frames), ["bucket", "queue", "s3-bucket"]);
    t.ok(readFileSync(written.image).length > 0);
  },
);
