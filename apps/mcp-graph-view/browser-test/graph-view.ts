/**
 * Loads the built page, dist/index.html, in Chromium, inside a minimal MCP
 * Apps host (host.ts) that enforces the CSP the page declares, and checks
 * that it draws the graph a tool result names. Every request is served
 * here: Cytoscape from node_modules (its integrity still checked), and the
 * stylesheet and icons from fixtures.
 *
 * Run it with `pnpm test:browser` after `pnpm build`. It needs Chromium for
 * the pinned Playwright: `pnpm exec playwright install chromium`.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium, type Browser, type Frame, type Page } from "playwright";
import t from "tap";
import type { McpUiHostContext } from "@modelcontextprotocol/ext-apps";
import { serializeInformationalGraph } from "@infrascan/cytoscape-serializer";
import type { InformationalGraph } from "@infrascan/informational-serializer";
import { CSP, CYTOSCAPE_SCRIPT, STYLESHEET_URL } from "../src/remote.ts";
import type { HostRecord, MountOptions } from "./host.ts";

type CallToolResult = MountOptions["toolResult"];

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const html = readFileSync(`${dist}index.html`, "utf8");
// The file the CDN serves: its integrity is checked against it.
const cytoscapeScript = readFileSync(
  fileURLToPath(
    new URL("../node_modules/cytoscape/dist/cytoscape.min.js", import.meta.url),
  ),
);

const ICON_URL = "https://cdn.infrascan.io/icons/lambda.svg";
const ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="orange"/></svg>`;
const STYLESHEET = [
  { selector: "node", style: { label: "data(name)" } },
  {
    selector: '[type = "lambda-function"]',
    style: { "background-image": ICON_URL, "background-fit": "contain" },
  },
];

/** The policy a host builds from the page's CSP, as the MCP Apps spec maps it. */
function policyFor({
  resourceDomains,
  connectDomains,
}: {
  resourceDomains: string[];
  connectDomains: string[];
}): string {
  const resources = resourceDomains.join(" ");
  return [
    "default-src 'none'",
    `script-src 'unsafe-inline' ${resources}`,
    `style-src 'unsafe-inline' ${resources}`,
    `img-src data: blob: ${resources}`,
    `font-src ${resources}`,
    `connect-src ${connectDomains.join(" ")}`,
    "frame-src 'none'",
  ].join("; ");
}

const ACCOUNT = "123456789012";
const REGION = `${ACCOUNT}-eu-west-1`;
const WORKERS = `${REGION}-workers`;
const QUEUE = "arn:aws:sqs:eu-west-1:123456789012:jobs";

function node(
  id: string,
  nodeType: string,
  parent?: string,
  extra: Partial<InformationalGraph["nodes"][number]> = {},
): InformationalGraph["nodes"][number] {
  return {
    $metadata: { version: "0.1.0", timestamp: 1 },
    $graph: { id, label: id, nodeType, nodeClass: "visual", parent },
    tenant: { provider: "aws", tenantId: ACCOUNT },
    resource: { id, name: id, category: nodeType },
    ...extra,
  } as InformationalGraph["nodes"][number];
}

/** A view with two functions collapsed into one node that reads a queue. */
const ELEMENTS = serializeInformationalGraph({
  nodes: [
    node(ACCOUNT, "AWS-Account"),
    node(REGION, "AWS-Region", ACCOUNT),
    node(WORKERS, "lambda-function", REGION, {
      resource: {
        id: WORKERS,
        name: WORKERS,
        category: "lambda",
        subcategory: "workers",
      },
      tags: [{ key: "workers::count", value: "2" }],
      location: { code: "eu-west-1" },
    }),
    node(QUEUE, "sqs-queue", REGION),
  ],
  edges: [
    {
      id: "workers-jobs",
      name: "reads",
      source: WORKERS,
      target: QUEUE,
      metadata: {},
    },
  ],
});

const GRAPH = { type: "view", environment: "prod", name: "no-workers" };
const TITLE = "prod: no-workers (v1)";

function text(value: string): CallToolResult["content"] {
  return [{ type: "text", text: value }];
}

const SHOW_RESULT: CallToolResult = {
  content: text("Saved."),
  structuredContent: { graph: GRAPH },
};

const ELEMENTS_RESULT: CallToolResult = {
  content: [],
  structuredContent: { title: TITLE, elements: ELEMENTS },
};

let hostBundle: string;
let browser: Browser;

t.before(async () => {
  const bundled = await build({
    entryPoints: [fileURLToPath(new URL("host.ts", import.meta.url))],
    bundle: true,
    write: false,
    format: "iife",
    platform: "browser",
    target: "es2022",
  });
  hostBundle = bundled.outputFiles[0].text;
  browser = await chromium.launch();
});

t.teardown(() => browser?.close());

interface Mounted {
  page: Page;
  frame: Frame;
  /** Console errors from the host and the page, CSP violations included. */
  errors: string[];
  /** URLs requested that nothing here serves. */
  unexpected: string[];
  /** URLs of the fixtures served. */
  served: string[];
  record(): Promise<HostRecord>;
}

const CORS = { "access-control-allow-origin": "*" };

async function mount(
  options: Partial<Omit<MountOptions, "html">> & { stylesheetStatus?: number },
): Promise<Mounted> {
  const page = await browser.newPage({ viewport: { width: 960, height: 700 } });
  const errors: string[] = [];
  const unexpected: string[] = [];
  const served: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));

  await page.route("**/*", (route) => {
    unexpected.push(route.request().url());
    return route.abort();
  });
  await page.route(CYTOSCAPE_SCRIPT.src, (route) => {
    served.push(route.request().url());
    return route.fulfill({
      body: cytoscapeScript,
      contentType: "application/javascript",
      headers: CORS,
    });
  });
  await page.route(STYLESHEET_URL, (route) => {
    served.push(route.request().url());
    return route.fulfill({
      status: options.stylesheetStatus ?? 200,
      body: JSON.stringify(STYLESHEET),
      contentType: "application/json",
      headers: CORS,
    });
  });
  await page.route(ICON_URL, (route) => {
    served.push(route.request().url());
    return route.fulfill({
      body: ICON,
      contentType: "image/svg+xml",
      headers: CORS,
    });
  });

  await page.setContent(`<!doctype html><body><script>${hostBundle}</script>`);
  const mountOptions: MountOptions = {
    html,
    policy: options.policy ?? policyFor(CSP),
    toolResult: options.toolResult ?? SHOW_RESULT,
    toolCallResult: options.toolCallResult ?? ELEMENTS_RESULT,
    hostContext: options.hostContext ?? {
      theme: "light",
      displayMode: "inline",
      availableDisplayModes: ["inline", "fullscreen"],
    },
    capabilities: options.capabilities ?? {
      serverTools: {},
      updateModelContext: { text: {} },
    },
  };
  await page.evaluate(
    (json) =>
      (
        window as unknown as { mountView(o: MountOptions): Promise<void> }
      ).mountView(JSON.parse(json)),
    JSON.stringify(mountOptions),
  );
  const frame = await (await page.waitForSelector("iframe")).contentFrame();
  if (frame == null) throw new Error("The page's frame did not load");
  await page.waitForFunction(
    () =>
      (window as unknown as { hostRecord: HostRecord }).hostRecord.initialized,
  );
  return {
    page,
    frame,
    errors,
    unexpected,
    served,
    record: () =>
      page.evaluate(
        () => (window as unknown as { hostRecord: HostRecord }).hostRecord,
      ),
  };
}

/** Waits for the page to draw its graph, and returns how many nodes it drew. */
async function drawnNodes(frame: Frame): Promise<number> {
  const handle = await frame.waitForFunction(
    () =>
      (
        window as unknown as { graph?: { nodes(): { length: number } } }
      ).graph?.nodes().length,
  );
  return (await handle.jsonValue()) as number;
}

async function statusOf(frame: Frame) {
  return frame.locator("#status").evaluate((status: HTMLElement) => ({
    hidden: status.hidden,
    kind: status.dataset.kind,
    text: status.textContent,
  }));
}

t.test("draws the graph a tool result names", async (t) => {
  const view = await mount({});
  t.teardown(() => view.page.close());

  t.equal(await drawnNodes(view.frame), 4);
  const { toolCalls } = await view.record();
  t.equal(toolCalls.length, 1, "calls one tool");
  t.match(toolCalls[0], {
    name: "get_graph_elements",
    arguments: { graph: GRAPH },
  });
  t.equal(await view.frame.locator("#title").textContent(), TITLE);
  t.equal(
    await view.frame.locator("#counts").textContent(),
    "4 resources, 1 relationship",
  );
  t.same(
    await view.frame.evaluate(
      (id) =>
        (
          window as unknown as {
            graph: { $id(i: string): { data(k: string): unknown } };
          }
        ).graph
          .$id(id)
          .data("name"),
      WORKERS,
    ),
    "workers (2)",
    "labels a collapsed node with its count",
  );
  t.equal(
    await view.frame.locator("#status").isVisible(),
    false,
    "shows no status once drawn",
  );
  await view.page.waitForTimeout(300);
  t.ok(view.served.includes(ICON_URL), "loads icons the stylesheet names");
  t.same(view.errors, [], "logs no errors, CSP violations included");
  t.same(view.unexpected, [], "requests nothing else");
});

t.test("shows a clicked resource and tells the model about it", async (t) => {
  const view = await mount({});
  t.teardown(() => view.page.close());
  await drawnNodes(view.frame);

  const box = await view.page.locator("iframe").boundingBox();
  const position = await view.frame.evaluate(
    (id) =>
      (
        window as unknown as {
          graph: {
            $id(i: string): { renderedPosition(): { x: number; y: number } };
          };
        }
      ).graph
        .$id(id)
        .renderedPosition(),
    QUEUE,
  );
  const canvas = await view.frame.locator("#graph-canvas").boundingBox();
  if (box == null || canvas == null) throw new Error("Nothing to click");
  await view.page.mouse.click(canvas.x + position.x, canvas.y + position.y);

  await view.frame.locator("#details:not([hidden])").waitFor();
  t.equal(await view.frame.locator("#details-title").textContent(), QUEUE);
  t.match(await view.frame.locator("#details-rows").textContent(), "sqs-queue");
  await view.page.waitForFunction(
    () =>
      (window as unknown as { hostRecord: HostRecord }).hostRecord.modelContexts
        .length > 0,
  );
  const [context] = (await view.record()).modelContexts as {
    content: { text: string }[];
  }[];
  t.match(context.content[0].text, `In the Infrascan graph of ${TITLE}`);
  t.match(context.content[0].text, `Id: ${QUEUE}`);
});

t.test(
  "does not share a selection when the host takes no context",
  async (t) => {
    const view = await mount({ capabilities: { serverTools: {} } });
    t.teardown(() => view.page.close());
    await drawnNodes(view.frame);
    // Returns nothing: Playwright would serialize the collection select returns.
    await view.frame.evaluate((id) => {
      (
        window as unknown as { graph: { $id(i: string): { select(): void } } }
      ).graph
        .$id(id)
        .select();
    }, QUEUE);
    await view.frame.locator("#details:not([hidden])").waitFor();
    await view.page.waitForTimeout(200);
    t.same((await view.record()).modelContexts, []);
  },
);

t.test("asks the host for full screen", async (t) => {
  const view = await mount({});
  t.teardown(() => view.page.close());
  await drawnNodes(view.frame);

  const button = view.frame.locator("#fullscreen");
  t.equal(await button.isVisible(), true);
  await button.click();
  await view.frame.waitForFunction(
    () => document.documentElement.dataset.displayMode === "fullscreen",
  );
  t.same((await view.record()).displayModes, ["fullscreen"]);
  t.equal(await button.textContent(), "Exit full screen");
});

t.test("hides full screen when the host does not offer it", async (t) => {
  const view = await mount({
    hostContext: { theme: "light", availableDisplayModes: ["inline"] },
  });
  t.teardown(() => view.page.close());
  await drawnNodes(view.frame);
  t.equal(await view.frame.locator("#fullscreen").isVisible(), false);
});

t.test("follows the host's dark theme", async (t) => {
  const hostContext: McpUiHostContext = { theme: "dark" };
  const view = await mount({ hostContext });
  t.teardown(() => view.page.close());
  await drawnNodes(view.frame);
  t.equal(
    await view.frame.evaluate(
      () => getComputedStyle(document.documentElement).backgroundColor,
    ),
    "rgb(13, 17, 23)",
  );
});

t.test("shows a failed tool's error without loading a graph", async (t) => {
  const view = await mount({
    toolResult: {
      content: text("No environment named qa. The environments are: prod."),
      isError: true,
    },
  });
  t.teardown(() => view.page.close());
  await view.frame.locator('#status[data-kind="error"]').waitFor();
  t.equal(
    (await statusOf(view.frame)).text,
    "No environment named qa. The environments are: prod.",
  );
  t.same((await view.record()).toolCalls, []);
});

t.test("shows why the server sent no elements", async (t) => {
  const view = await mount({
    toolCallResult: {
      content: text("prod has 4812 resources, more than 2000: show a view."),
      isError: true,
    },
  });
  t.teardown(() => view.page.close());
  await view.frame.locator('#status[data-kind="error"]').waitFor();
  t.match((await statusOf(view.frame)).text, "more than 2000");
});

t.test("draws without icons when the stylesheet cannot load", async (t) => {
  const view = await mount({ stylesheetStatus: 503 });
  t.teardown(() => view.page.close());
  t.equal(await drawnNodes(view.frame), 4);
  const status = await statusOf(view.frame);
  t.equal(status.kind, "notice");
  t.match(status.text, "Could not load Infrascan's graph styles");
});

t.test("is held to the CSP it declares", async (t) => {
  const view = await mount({
    policy: policyFor({
      ...CSP,
      resourceDomains: ["https://cdn.infrascan.io"],
    }),
  });
  t.teardown(() => view.page.close());
  await view.frame.locator('#status[data-kind="error"]').waitFor();
  t.match((await statusOf(view.frame)).text, "Could not load Cytoscape");
  t.ok(
    view.errors.some((error) => error.includes("Content Security Policy")),
    "the browser reports the violation",
  );
});
