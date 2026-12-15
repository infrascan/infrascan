import type { SpritesheetSource } from "./atlas";
import {
  GraphRenderer,
  type NodeConnection,
  type NodeDetails,
} from "./renderer";
import type {
  GraphData,
  GraphElement,
  GraphNode,
  GraphStyle,
  LayoutOptions,
} from "./types";

export interface ViewerOptions {
  graph?: GraphData | GraphElement[];
  style?: GraphStyle;
  spritesheets?: SpritesheetSource[];
  /** `auto` follows the system's setting. Default: `auto`. */
  theme?: "dark" | "light" | "auto";
  layout?: LayoutOptions;
  /**
   * The buttons shown for the selected node, in place of the viewer's own Hide button. Called each time the panel
   * is drawn, so the buttons can depend on the node.
   */
  actions?: (details: NodeDetails) => ViewerAction[];
}

export interface ViewerAction {
  label: string;
  /** Said by screen readers and shown on hover. Default: the label. */
  title?: string;
  run: () => void;
}

export interface Viewer {
  renderer: GraphRenderer;
  /** The element the viewer built inside the container. Its `--isg-*` custom properties carry the theme. */
  root: HTMLElement;
  setGraph: (graph: GraphData | GraphElement[]) => void;
  setTheme: (theme: "dark" | "light") => void;
  getTheme: () => "dark" | "light";
  destroy: () => void;
}

const STYLE_ID = "infrascan-graph-viewer-style";
const MOST_RESULTS = 8;
const MOST_CONNECTIONS = 40;
const MOST_DATA = 20000;

const CSS = `
.isg-root { position: relative; width: 100%; height: 100%; overflow: hidden;
  font: 13px/1.45 Inter, system-ui, -apple-system, "Segoe UI", Helvetica, Arial, sans-serif;
  --isg-surface: rgba(24, 29, 40, 0.92); --isg-border: rgba(255, 255, 255, 0.1); --isg-text: #e6ebf5;
  --isg-muted: #8f9bb0; --isg-hover: rgba(255, 255, 255, 0.07); --isg-accent: #5b9dff;
  --isg-shadow: 0 8px 30px rgba(0, 0, 0, 0.35); color: var(--isg-text); }
.isg-root[data-theme="light"] { --isg-surface: rgba(255, 255, 255, 0.94); --isg-border: rgba(15, 23, 42, 0.12);
  --isg-text: #0f172a; --isg-muted: #64748b; --isg-hover: rgba(15, 23, 42, 0.06); --isg-accent: #2563eb;
  --isg-shadow: 0 8px 30px rgba(15, 23, 42, 0.12); }
.isg-root * { box-sizing: border-box; }
.isg-canvas { position: absolute; inset: 0; }
.isg-card { background: var(--isg-surface); border: 1px solid var(--isg-border); border-radius: 10px;
  box-shadow: var(--isg-shadow); backdrop-filter: blur(10px); }
.isg-toolbar { position: absolute; top: 12px; left: 12px; display: flex; gap: 8px; align-items: flex-start; }
.isg-search { width: 260px; }
.isg-search input { width: 100%; height: 36px; padding: 0 12px; border: 0; outline: 0; background: transparent;
  color: inherit; font: inherit; }
.isg-search input::placeholder { color: var(--isg-muted); }
.isg-results { border-top: 1px solid var(--isg-border); padding: 4px; }
.isg-result { display: flex; justify-content: space-between; gap: 12px; width: 100%; padding: 6px 8px; border: 0;
  border-radius: 6px; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.isg-result[aria-selected="true"], .isg-result:hover { background: var(--isg-hover); }
.isg-result span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.isg-result span + span { color: var(--isg-muted); flex: none; max-width: 45%; }
.isg-buttons { display: flex; padding: 3px; gap: 2px; }
.isg-button { min-width: 30px; height: 30px; padding: 0 8px; border: 0; border-radius: 7px; background: transparent;
  color: inherit; font: inherit; font-weight: 600; cursor: pointer; }
.isg-button:hover { background: var(--isg-hover); }
.isg-button:focus-visible, .isg-result:focus-visible, .isg-link:focus-visible { outline: 2px solid var(--isg-accent); }
.isg-actions { display: flex; flex-wrap: wrap; gap: 6px; margin: 10px 0 2px; }
.isg-actions .isg-button { border: 1px solid var(--isg-border); }
.isg-stats { position: absolute; left: 12px; bottom: 12px; padding: 4px 10px; color: var(--isg-muted);
  font-size: 12px; pointer-events: none; }
.isg-panel { position: absolute; top: 12px; right: 12px; bottom: 12px; width: 340px; max-width: calc(100% - 24px);
  display: flex; flex-direction: column; }
.isg-panel[hidden], .isg-button[hidden] { display: none; }
.isg-panel header { display: flex; gap: 8px; align-items: flex-start; padding: 14px 14px 10px; }
.isg-panel h2 { margin: 0; font-size: 15px; line-height: 1.3; overflow-wrap: anywhere; }
.isg-panel header > div { flex: 1; min-width: 0; }
.isg-type { color: var(--isg-muted); font-size: 12px; }
.isg-body { overflow: auto; padding: 0 14px 14px; }
.isg-body h3 { margin: 16px 0 6px; font-size: 11px; font-weight: 600; letter-spacing: 0.06em;
  text-transform: uppercase; color: var(--isg-muted); }
.isg-id { font: 12px/1.4 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; overflow-wrap: anywhere;
  color: var(--isg-muted); user-select: all; }
.isg-link { display: flex; justify-content: space-between; gap: 10px; width: 100%; padding: 5px 8px;
  margin: 0 -8px; border: 0; border-radius: 6px; background: transparent; color: inherit; font: inherit;
  text-align: left; cursor: pointer; }
.isg-link:hover { background: var(--isg-hover); }
.isg-link span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.isg-link span + span { color: var(--isg-muted); flex: none; max-width: 50%; }
.isg-path { display: flex; flex-wrap: wrap; gap: 2px 4px; align-items: center; color: var(--isg-muted); }
.isg-path .isg-link { flex: none; width: auto; max-width: 100%; margin: 0; padding: 2px 6px; }
.isg-path > span { flex: none; }
.isg-more { color: var(--isg-muted); padding: 4px 0; }
.isg-body details { margin-top: 16px; }
.isg-body summary { cursor: pointer; font-size: 11px; font-weight: 600; letter-spacing: 0.06em;
  text-transform: uppercase; color: var(--isg-muted); }
.isg-body pre { margin: 8px 0 0; padding: 10px; border-radius: 8px; background: var(--isg-hover);
  font: 11.5px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; white-space: pre-wrap;
  overflow-wrap: anywhere; }
@media (max-width: 640px) { .isg-search { width: 170px; } .isg-panel { top: auto; height: 55%; } }
`;

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const created = document.createElement(tag);
  if (className != null) {
    created.className = className;
  }
  if (text != null) {
    created.textContent = text;
  }
  return created;
}

function nameOf(node: GraphNode): string {
  return node.label ?? node.id;
}

/**
 * Shows a graph with the controls most pages want around it: search, zoom buttons, a light and dark theme, and a
 * panel describing the selected node. Everything is built inside `container`.
 */
export function createViewer(
  container: HTMLElement,
  options: ViewerOptions = {},
): Viewer {
  if (document.getElementById(STYLE_ID) == null) {
    const style = element("style");
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  const system = window.matchMedia?.("(prefers-color-scheme: light)");
  let theme: "dark" | "light" =
    options.theme === "dark" || options.theme === "light"
      ? options.theme
      : "dark";
  if ((options.theme ?? "auto") === "auto" && system?.matches) {
    theme = "light";
  }

  const root = element("div", "isg-root");
  root.dataset.theme = theme;
  const canvasHost = element("div", "isg-canvas");
  root.appendChild(canvasHost);
  container.appendChild(root);

  const renderer = new GraphRenderer(canvasHost, {
    style: options.style,
    spritesheets: options.spritesheets,
    layout: options.layout,
    theme,
    // Keep the graph clear of the toolbar.
    padding: { top: 64 },
  });

  // Toolbar: search, then zoom and theme buttons.
  const toolbar = element("div", "isg-toolbar");
  const search = element("div", "isg-search isg-card");
  const input = element("input");
  input.type = "search";
  input.placeholder = "Search resources  /";
  input.setAttribute("aria-label", "Search resources");
  input.autocomplete = "off";
  input.spellcheck = false;
  const results = element("div", "isg-results");
  results.hidden = true;
  search.append(input, results);

  const buttons = element("div", "isg-buttons isg-card");
  const button = (text: string, label: string, action: () => void) => {
    const created = element("button", "isg-button", text);
    created.type = "button";
    created.title = label;
    created.setAttribute("aria-label", label);
    created.addEventListener("click", action);
    buttons.appendChild(created);
    return created;
    return created;
  };
  button("+", "Zoom in", () => renderer.zoomBy(1.5));
  button("−", "Zoom out", () => renderer.zoomBy(1 / 1.5));
  button("Fit", "Fit the graph in view", () => renderer.fit());
  const setTheme = (next: "dark" | "light") => {
    theme = next;
    root.dataset.theme = theme;
    renderer.setTheme(theme);
  };
  button("Theme", "Switch between light and dark", () =>
    setTheme(theme === "dark" ? "light" : "dark"),
  );
  const showAll = button("", "Show the hidden nodes again", () =>
    renderer.show(),
  );
  showAll.hidden = true;
  toolbar.append(search, buttons);

  const stats = element("div", "isg-stats isg-card");
  const panel = element("aside", "isg-panel isg-card");
  panel.hidden = true;
  root.append(toolbar, stats, panel);

  const go = (node: GraphNode) => {
    renderer.select(node.id);
    renderer.focus(node.id);
  };

  const link = (node: GraphNode, note?: string) => {
    const created = element("button", "isg-link");
    created.type = "button";
    created.append(element("span", undefined, nameOf(node)));
    if (note != null && note !== "") {
      created.append(element("span", undefined, note));
    }
    created.addEventListener("click", () => go(node));
    return created;
  };

  const section = (
    body: HTMLElement,
    title: string,
    connections: NodeConnection[],
  ) => {
    if (connections.length === 0) {
      return;
    }
    body.append(element("h3", undefined, `${title} (${connections.length})`));
    connections.slice(0, MOST_CONNECTIONS).forEach((connection) => {
      body.append(
        link(connection.node, connection.edge.label ?? connection.node.type),
      );
    });
    if (connections.length > MOST_CONNECTIONS) {
      body.append(
        element(
          "div",
          "isg-more",
          `and ${connections.length - MOST_CONNECTIONS} more`,
        ),
      );
    }
  };

  const showDetails = (selected: GraphNode | null) => {
    const details = selected != null ? renderer.describe(selected.id) : null;
    panel.replaceChildren();
    panel.hidden = details == null;
    if (details == null) {
      return;
    }
    const { node } = details;
    const header = element("header");
    const heading = element("div");
    heading.append(element("h2", undefined, nameOf(node)));
    if (node.type != null) {
      heading.append(element("div", "isg-type", node.type));
    }
    const close = element("button", "isg-button", "✕");
    close.type = "button";
    close.setAttribute("aria-label", "Close");
    close.addEventListener("click", () => renderer.select(null));
    header.append(heading, close);
    const actions = options.actions?.(details) ?? [
      {
        label: "Hide",
        title: "Hide this node and its connections",
        run: () => renderer.hide(node.id),
      },
    ];
    const actionRow = element("div", "isg-actions");
    actions.forEach((action) => {
      const created = element("button", "isg-button", action.label);
      created.type = "button";
      created.title = action.title ?? action.label;
      created.setAttribute("aria-label", action.title ?? action.label);
      created.addEventListener("click", action.run);
      actionRow.append(created);
    });

    const body = element("div", "isg-body");
    body.append(element("div", "isg-id", node.id));
    if (actions.length > 0) {
      body.append(actionRow);
    }
    if (details.ancestors.length > 0) {
      body.append(element("h3", undefined, "Inside"));
      const path = element("div", "isg-path");
      details.ancestors.forEach((ancestor, position) => {
        if (position > 0) {
          path.append(element("span", undefined, "›"));
        }
        path.append(link(ancestor));
      });
      body.append(path);
    }
    if (details.children.length > 0) {
      body.append(
        element("h3", undefined, `Contains (${details.children.length})`),
      );
      details.children
        .slice(0, MOST_CONNECTIONS)
        .forEach((child) => body.append(link(child, child.type)));
      if (details.children.length > MOST_CONNECTIONS) {
        body.append(
          element(
            "div",
            "isg-more",
            `and ${details.children.length - MOST_CONNECTIONS} more`,
          ),
        );
      }
    }
    section(body, "Connects to", details.outgoing);
    section(body, "Connected from", details.incoming);
    if (node.data != null) {
      const data = element("details");
      data.append(element("summary", undefined, "Data"));
      let text: string;
      try {
        text = JSON.stringify(node.data, null, 2);
      } catch {
        text = "This node's data cannot be shown.";
      }
      if (text.length > MOST_DATA) {
        text = `${text.slice(0, MOST_DATA)}\n…`;
      }
      data.append(element("pre", undefined, text));
      body.append(data);
    }
    panel.append(header, body);
  };
  let shownNode: GraphNode | null = null;
  renderer.on("select", (node) => {
    shownNode = node;
    showDetails(node);
  });

  const count = (total: number, word: string) =>
    `${total.toLocaleString()} ${word}${total === 1 ? "" : "s"}`;
  const showStats = () => {
    const all = renderer.nodes;
    let out = 0;
    for (let i = 0; i < all.length; i += 1) {
      if (renderer.isHidden(all[i].id)) {
        out += 1;
      }
    }
    stats.textContent = `${count(all.length, "node")} · ${count(
      renderer.edges.length,
      "edge",
    )}${out > 0 ? ` · ${out.toLocaleString()} hidden` : ""}`;
    showAll.hidden = out === 0;
    showAll.textContent = `Show ${out.toLocaleString()} hidden`;
  };
  renderer.on("hidden", () => {
    showStats();
    // What the selected node connects to may have changed.
    showDetails(shownNode);
  });

  // Search: matches on name, id and type, and lists the first few.
  let matches: GraphNode[] = [];
  let active = 0;
  const showResults = () => {
    results.replaceChildren();
    results.hidden = matches.length === 0;
    matches.forEach((node, position) => {
      const row = element("button", "isg-result");
      row.type = "button";
      row.setAttribute("aria-selected", String(position === active));
      row.append(element("span", undefined, nameOf(node)));
      if (node.type != null) {
        row.append(element("span", undefined, node.type));
      }
      row.addEventListener("click", () => {
        go(node);
        matches = [];
        showResults();
      });
      results.appendChild(row);
    });
  };
  input.addEventListener("input", () => {
    const query = input.value.trim().toLowerCase();
    matches = [];
    active = 0;
    if (query !== "") {
      const all = renderer.nodes;
      for (let i = 0; i < all.length && matches.length < MOST_RESULTS; i += 1) {
        const node = all[i];
        if (
          !renderer.isHidden(node.id) &&
          (nameOf(node).toLowerCase().includes(query) ||
            node.id.toLowerCase().includes(query) ||
            (node.type ?? "").toLowerCase().includes(query))
        ) {
          matches.push(node);
        }
      }
    }
    showResults();
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      active =
        (active + step + Math.max(matches.length, 1)) %
        Math.max(matches.length, 1);
      showResults();
    } else if (event.key === "Enter" && matches[active] != null) {
      go(matches[active]);
      matches = [];
      showResults();
      input.blur();
    } else if (event.key === "Escape") {
      matches = [];
      showResults();
      input.blur();
    }
  });

  const onKey = (event: KeyboardEvent) => {
    const typing =
      event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLTextAreaElement;
    if (event.key === "/" && !typing) {
      event.preventDefault();
      input.focus();
    } else if (event.key === "Escape" && !typing) {
      renderer.select(null);
    }
  };
  document.addEventListener("keydown", onKey);

  const setGraph = (graph: GraphData | GraphElement[]) => {
    renderer.setGraph(graph);
    shownNode = null;
    showDetails(null);
    showStats();
  };
  setGraph(options.graph ?? { nodes: [], edges: [] });

  return {
    renderer,
    root,
    setGraph,
    setTheme,
    getTheme: () => theme,
    destroy: () => {
      document.removeEventListener("keydown", onKey);
      renderer.destroy();
      root.remove();
    },
  };
}
