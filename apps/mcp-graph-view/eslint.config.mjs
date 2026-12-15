import { defineConfig, globalIgnores } from "eslint/config";
import root from "../../eslint.config.mjs";

/**
 * The repository's rules, for a page bundled for the browser: Vite resolves
 * imports with their .ts extensions, and every dependency is bundled into
 * the page at build time, so devDependencies is where they belong.
 */
export default defineConfig([
  ...root,
  // Tests are not linted, as the root config skips *.test.ts.
  globalIgnores(["eslint.config.mjs", "browser-test/graph-view.ts"]),
  {
    rules: {
      "import/extensions": ["error", "ignorePackages", { ts: "always" }],
      "import/no-extraneous-dependencies": [
        "error",
        { devDependencies: true },
      ],
      // Marks a promise the page does not wait for, e.g. void restyle().
      "no-void": ["error", { allowAsStatement: true }],
    },
  },
]);
