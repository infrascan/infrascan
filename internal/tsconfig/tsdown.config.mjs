/**
 * Build for the published libraries: CommonJS and ESM bundles of
 * src/index.ts, with type declarations for each.
 *
 * `fixedExtension: false` keeps the layout these packages publish: without
 * `"type": "module"` the CommonJS bundle is `index.js` and the ESM bundle is
 * `index.mjs`, matching `main`, `module` and `exports` in each package.json.
 *
 * Packages run `tsdown --config ../../internal/tsconfig/tsdown.config.mjs`.
 * tsdown resolves paths from the config file's folder by default, so `cwd`
 * points it back at the package being built.
 */
export default {
  cwd: process.cwd(),
  entry: ["src/index.ts"],
  format: ["cjs", "esm"],
  dts: { sourcemap: false },
  sourcemap: false,
  target: "node18",
  fixedExtension: false,
  // A default export stays `exports.default` in the CommonJS bundle, as tsup
  // emitted it, rather than replacing `module.exports`: CommonJS consumers
  // read it as `require(pkg).default`.
  outputOptions: { exports: "named" },
  // Leave every package import to the consumer's install, as tsup did:
  // runtime imports must be in dependencies, and declarations reference
  // other packages' types instead of copying them in.
  deps: { neverBundle: true },
};
