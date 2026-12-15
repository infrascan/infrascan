// Writes dist/app.html: the app's script and the AWS icon preset, in one page.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const preset = (file) =>
  readFileSync(require.resolve(`@infrascan/graph-renderer/presets/aws/${file}`));
// A "<" in inlined JSON or script could otherwise end the script element early.
const json = (file) => preset(file).toString("utf8").replace(/</g, "\\u003c");

const bundle = readdirSync("dist").find((file) => /^app\..*js$/.test(file));
const script = readFileSync(`dist/${bundle}`, "utf8").replace(
  /<\/script/gi,
  "<\\/script",
);

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>Infrascan view</title>
</head>
<body>
<div id="app"></div>
<script>window.INFRASCAN_PRESET = { style: ${json("style.json")}, icons: ${json(
  "icons.json",
)}, image: "data:image/png;base64,${preset("icons.png").toString("base64")}" };</script>
<script>${script}</script>
</body>
</html>
`;
writeFileSync("dist/app.html", html);
console.log(`dist/app.html ${(html.length / 1024).toFixed(0)} kB`);
