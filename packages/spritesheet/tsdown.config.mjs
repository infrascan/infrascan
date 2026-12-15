// eslint-disable-next-line import/no-extraneous-dependencies -- build configuration, never shipped
import base from "@infrascan/tsconfig/tsdown.config.mjs";

/**
 * The library builds as the other published packages do. The command line entry is added as a second, CommonJS-only
 * bundle, since it is only ever run and never imported.
 */
export default [
  base,
  {
    ...base,
    entry: ["src/cli.ts"],
    format: ["cjs"],
    dts: false,
    clean: false,
  },
];
