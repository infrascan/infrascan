import "./style.css";
import {
  App,
  applyDocumentTheme,
  applyHostFonts,
  applyHostStyleVariables,
  type McpUiHostContext,
} from "@modelcontextprotocol/ext-apps";
import type { Core, CytoscapeOptions, NodeSingular } from "cytoscape";
import {
  GRAPH_ELEMENTS_TOOL,
  isGraphElementsContent,
  isShowGraphContent,
} from "./contract.ts";
import {
  describeCounts,
  detailRows,
  selectionContext,
  toDrawn,
  type DrawnNodeData,
} from "./elements.ts";
import { fetchStylesheet, themeRules } from "./stylesheet.ts";

declare global {
  interface Window {
    /** Cytoscape, from its CDN. */
    cytoscape?: (options: CytoscapeOptions) => Core;
    /** The graph drawn, as `infrascan render` exposes it. */
    graph?: Core;
  }
}

function byId<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

const ui = {
  title: byId<HTMLHeadingElement>("title"),
  counts: byId<HTMLParagraphElement>("counts"),
  fit: byId<HTMLButtonElement>("fit"),
  fullscreen: byId<HTMLButtonElement>("fullscreen"),
  canvas: byId<HTMLDivElement>("graph-canvas"),
  details: byId<HTMLElement>("details"),
  detailsTitle: byId<HTMLHeadingElement>("details-title"),
  detailsRows: byId<HTMLDListElement>("details-rows"),
  status: byId<HTMLParagraphElement>("status"),
};

/** Shows a message over the graph, or under it as a notice, or hides it. */
function setStatus(
  message: string | undefined,
  kind: "info" | "error" | "notice" = "info",
) {
  ui.status.hidden = message == null;
  ui.status.textContent = message ?? "";
  ui.status.dataset.kind = kind;
}

const app = new App({ name: "infrascan-graph-view", version: "1.0.0" });

// Fetched while the server is asked for the graph.
const stylesheet = fetchStylesheet();

let graph: Core | undefined;
let title = "";
let theme: "light" | "dark" = "light";
let displayMode: string = "inline";

function textOf(result: { content?: { type: string; text?: string }[] }) {
  return (result.content ?? [])
    .flatMap((block) => (block.type === "text" ? [block.text ?? ""] : []))
    .join("\n")
    .trim();
}

function canUpdateModelContext(): boolean {
  return app.getHostCapabilities()?.updateModelContext != null;
}

function showDetails(node: DrawnNodeData | undefined) {
  ui.details.hidden = node == null;
  if (node == null) return;
  ui.detailsTitle.textContent = node.name ?? node.id;
  ui.detailsRows.replaceChildren(
    ...detailRows(node).flatMap(([label, value]) => {
      const term = document.createElement("dt");
      term.textContent = label;
      const description = document.createElement("dd");
      description.textContent = value;
      return [term, description];
    }),
  );
}

/** Tells the model which resource the user selected, where the host lets it. */
async function shareSelection(node: DrawnNodeData | undefined) {
  if (!canUpdateModelContext()) return;
  try {
    await app.updateModelContext({
      content:
        node == null
          ? []
          : [{ type: "text", text: selectionContext(title, node) }],
    });
  } catch (err) {
    console.warn("Could not share the selection", err);
  }
}

function onSelectionChange(cy: Core) {
  const selected = cy.nodes(":selected");
  const node =
    selected.length === 1
      ? ((selected[0] as NodeSingular).data() as DrawnNodeData)
      : undefined;
  showDetails(node);
  void shareSelection(node);
}

async function restyle() {
  if (graph == null) return;
  const { rules } = await stylesheet;
  graph.style([...rules, ...themeRules(theme)]);
}

async function draw(elementsTitle: string, elements: unknown[]) {
  const { cytoscape } = window;
  if (cytoscape == null) {
    setStatus(
      "Could not load Cytoscape, which draws the graph, from cdnjs.cloudflare.com.",
      "error",
    );
    return;
  }
  title = elementsTitle;
  ui.title.textContent = elementsTitle;
  const drawn = toDrawn(elements as Parameters<typeof toDrawn>[0]);
  ui.counts.textContent = describeCounts(drawn);
  if (drawn.length === 0) {
    setStatus("This graph has no resources to draw.");
    return;
  }
  setStatus(`Laying out ${describeCounts(drawn)}…`);
  // Let the status paint before the layout blocks the page.
  await new Promise((resolve) => {
    requestAnimationFrame(resolve);
  });

  const { rules, error } = await stylesheet;
  graph = cytoscape({
    container: ui.canvas,
    elements: drawn,
    style: [...rules, ...themeRules(theme)],
    layout: {
      name: "cose",
      animate: false,
      nodeDimensionsIncludeLabels: true,
      padding: 24,
    },
    wheelSensitivity: 0.3,
  });
  window.graph = graph;
  const cy = graph;
  cy.on("select unselect", "node", () => onSelectionChange(cy));
  ui.fit.disabled = false;
  setStatus(error, "notice");
}

/** Shows the graph a tool result names, by asking the server for its elements. */
async function show(result: Parameters<NonNullable<App["ontoolresult"]>>[0]) {
  if (result.isError) {
    setStatus(textOf(result) || "The tool failed.", "error");
    return;
  }
  if (!isShowGraphContent(result.structuredContent)) {
    setStatus("This result names no graph to show.", "error");
    return;
  }
  setStatus("Loading the graph…");
  let elements;
  try {
    elements = await app.callServerTool({
      name: GRAPH_ELEMENTS_TOOL,
      arguments: { graph: result.structuredContent.graph },
    });
  } catch (err) {
    setStatus(`Could not load the graph: ${(err as Error).message}`, "error");
    return;
  }
  if (elements.isError) {
    setStatus(textOf(elements) || "Could not load the graph.", "error");
    return;
  }
  if (!isGraphElementsContent(elements.structuredContent)) {
    setStatus("The server sent no graph to draw.", "error");
    return;
  }
  await draw(
    elements.structuredContent.title,
    elements.structuredContent.elements,
  );
}

/** Follows the host's theme, styles and display mode, as far as given. */
function applyHostContext(context: McpUiHostContext | undefined) {
  if (context == null) return;
  if (context.theme != null) {
    theme = context.theme;
    applyDocumentTheme(context.theme);
  }
  if (context.styles?.variables != null) {
    applyHostStyleVariables(context.styles.variables);
  }
  if (context.styles?.css?.fonts != null) {
    applyHostFonts(context.styles.css.fonts);
  }
  if (context.availableDisplayModes != null) {
    ui.fullscreen.hidden =
      !context.availableDisplayModes.includes("fullscreen");
  }
  if (context.displayMode != null) {
    displayMode = context.displayMode;
    document.documentElement.dataset.displayMode = displayMode;
    ui.fullscreen.textContent =
      displayMode === "fullscreen" ? "Exit full screen" : "Full screen";
  }
  if (context.theme != null || context.styles != null) void restyle();
  graph?.resize();
}

ui.fit.addEventListener("click", () => graph?.fit(undefined, 24));
ui.fullscreen.addEventListener("click", async () => {
  const mode = displayMode === "fullscreen" ? "inline" : "fullscreen";
  try {
    const result = await app.requestDisplayMode({ mode });
    applyHostContext({ displayMode: result.mode });
  } catch (err) {
    console.warn("Could not change the display mode", err);
  }
});

// Set before connecting: the host can send the result as soon as it has
// initialized the page.
app.ontoolresult = (result) => {
  void show(result);
};
app.ontoolcancelled = () => {
  setStatus("The tool call was cancelled, so there is no graph to show.");
};
app.onhostcontextchanged = (context) => applyHostContext(context);

await app.connect();
applyHostContext(app.getHostContext());
