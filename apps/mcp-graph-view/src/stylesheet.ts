import type { Stylesheet } from "cytoscape";
import { STYLESHEET_URL } from "./remote.ts";

/** Used when Infrascan's stylesheet cannot be fetched: plain, labelled nodes. */
const FALLBACK: Stylesheet[] = [
  { selector: "node", style: { label: "data(name)" } },
  {
    selector: "edge",
    style: {
      width: 1,
      "curve-style": "bezier",
      "target-arrow-shape": "triangle",
    },
  },
];

/**
 * Infrascan's graph stylesheet, or a plain one and why, when it cannot be
 * fetched: the graph is still drawn, without icons.
 */
export async function fetchStylesheet(): Promise<{
  rules: Stylesheet[];
  error?: string;
}> {
  try {
    const response = await fetch(STYLESHEET_URL);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const rules: unknown = await response.json();
    if (!Array.isArray(rules)) throw new Error("not a list of rules");
    return { rules: rules as Stylesheet[] };
  } catch (err) {
    return {
      rules: FALLBACK,
      error: `Could not load Infrascan's graph styles from ${
        new URL(STYLESHEET_URL).host
      } (${(err as Error).message}), so icons are not shown.`,
    };
  }
}

/**
 * A CSS colour, such as a host's `var(--color-text-primary)` or an
 * `oklch()` value, as the `rgb()` Cytoscape can read: drawn on a pixel and
 * read back.
 */
function resolveColor(cssValue: string): string {
  const probe = document.createElement("span");
  probe.style.color = cssValue;
  document.body.append(probe);
  const computed = getComputedStyle(probe).color;
  probe.remove();
  const context = document.createElement("canvas").getContext("2d");
  if (context == null) return computed;
  context.fillStyle = computed;
  context.fillRect(0, 0, 1, 1);
  const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
  return `rgb(${red}, ${green}, ${blue})`;
}

/**
 * Rules drawn over Infrascan's stylesheet, so the graph follows the host's
 * theme: label and edge colours from it, parents' labels above them, and a
 * mark on collapsed nodes. They set only what that stylesheet leaves unset,
 * except how opaque parents are, which dark themes need.
 */
export function themeRules(theme: "light" | "dark"): Stylesheet[] {
  const text = resolveColor("var(--graph-text)");
  const line = resolveColor("var(--graph-line)");
  const accent = resolveColor("var(--graph-accent)");
  return [
    {
      selector: "node",
      style: { color: text, "font-size": 11, "min-zoomed-font-size": 6 },
    },
    {
      selector: ":parent",
      style: {
        "text-valign": "top",
        "text-halign": "center",
        "background-opacity": theme === "dark" ? 0.2 : 0.6,
        "border-color": line,
      },
    },
    {
      selector: "edge",
      style: {
        "line-color": line,
        "target-arrow-color": line,
        "curve-style": "bezier",
      },
    },
    {
      selector: "node[collapsed]",
      style: {
        "border-width": 2,
        "border-style": "double",
        "border-color": accent,
      },
    },
    {
      selector: ":selected",
      style: {
        "overlay-color": accent,
        "overlay-opacity": 0.25,
        "line-color": accent,
        "target-arrow-color": accent,
      },
    },
  ];
}
