import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import t from "tap";
import { CSP, CYTOSCAPE_SCRIPT, STYLESHEET_URL } from "./remote.ts";

/**
 * Checks the built page, dist/index.html, and the CSP built with it, so an
 * MCP host that allows only the declared origins can load everything it
 * references.
 */
const dist = fileURLToPath(new URL("../dist/", import.meta.url));

if (!existsSync(`${dist}index.html`)) {
  t.fail("dist/index.html is missing: run pnpm build first");
} else {
  const html = readFileSync(`${dist}index.html`, "utf8");

  t.test("writes the CSP from src/remote.ts", async (t) => {
    t.same(JSON.parse(readFileSync(`${dist}csp.json`, "utf8")), CSP);
  });

  t.test("inlines everything but the declared origins", async (t) => {
    const references = [...html.matchAll(/\s(?:src|href)="([^"]*)"/g)].map(
      ([, url]) => url,
    );
    t.same(references, [CYTOSCAPE_SCRIPT.src], "only Cytoscape is fetched");
    references.forEach((url) => {
      t.ok(
        CSP.resourceDomains.includes(new URL(url).origin),
        `${url} is in resourceDomains`,
      );
    });
  });

  t.test("checks Cytoscape's integrity", async (t) => {
    t.ok(html.includes(`integrity="${CYTOSCAPE_SCRIPT.integrity}"`));
  });

  t.test("may fetch the stylesheet", async (t) => {
    t.ok(CSP.connectDomains.includes(new URL(STYLESHEET_URL).origin));
  });
}
