import type {
  GraphNode,
  GraphStyle,
  NodeStyle,
  StyleRule,
  Theme,
} from "./types";

export const darkTheme: Theme = {
  background: "#0e1117",
  grid: "rgba(255, 255, 255, 0.07)",
  nodeFill: "#1c2230",
  nodeBorder: "#39445a",
  nodeShape: "rounded",
  nodeSize: 48,
  groupColors: ["#7c8aa5", "#4c9aff", "#2dd4bf", "#a78bfa", "#f59e0b"],
  groupFillOpacity: 0.07,
  groupBorderOpacity: 0.55,
  groupRadius: 12,
  edge: "rgba(138, 153, 181, 0.5)",
  edgeWidth: 1.2,
  edgeCurvature: 0.12,
  accent: "#5b9dff",
  dimOpacity: 0.18,
  label: "#c5cedd",
  labelHalo: "rgba(14, 17, 23, 0.85)",
  groupLabel: "#e6ebf5",
  font: "Inter, system-ui, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif",
  labelSize: 11,
};

export const lightTheme: Theme = {
  ...darkTheme,
  background: "#f6f7f9",
  grid: "rgba(15, 23, 42, 0.09)",
  nodeFill: "#ffffff",
  nodeBorder: "#c8d0dc",
  groupColors: ["#64748b", "#2563eb", "#0d9488", "#7c3aed", "#d97706"],
  groupFillOpacity: 0.06,
  groupBorderOpacity: 0.5,
  edge: "rgba(71, 85, 105, 0.45)",
  accent: "#2563eb",
  dimOpacity: 0.15,
  label: "#334155",
  labelHalo: "rgba(246, 247, 249, 0.85)",
  groupLabel: "#0f172a",
};

/** A colour as red, green, blue and alpha, each from 0 to 255. */
export type Rgba = [number, number, number, number];

const NAMED: Record<string, Rgba> = {
  transparent: [0, 0, 0, 0],
  white: [255, 255, 255, 255],
  black: [0, 0, 0, 255],
};

const parsed = new Map<string, Rgba>();

function parseHex(hex: string): Rgba | undefined {
  const digits =
    hex.length <= 4
      ? hex
          .split("")
          .map((digit) => digit + digit)
          .join("")
      : hex;
  if (!/^([0-9a-f]{6}|[0-9a-f]{8})$/i.test(digits)) {
    return undefined;
  }
  const value = (offset: number) =>
    parseInt(digits.slice(offset, offset + 2), 16);
  return [value(0), value(2), value(4), digits.length === 8 ? value(6) : 255];
}

function parseFunction(text: string): Rgba | undefined {
  const match = /^rgba?\(([^)]+)\)$/i.exec(text);
  if (match == null) {
    return undefined;
  }
  const parts = match[1].split(/[\s,/]+/).filter((part) => part !== "");
  const channel = (part: string, whole: number) =>
    part.endsWith("%") ? (parseFloat(part) / 100) * whole : parseFloat(part);
  const values = [
    channel(parts[0] ?? "", 255),
    channel(parts[1] ?? "", 255),
    channel(parts[2] ?? "", 255),
    parts.length > 3 ? channel(parts[3], 1) * 255 : 255,
  ];
  if (values.some((value) => Number.isNaN(value))) {
    return undefined;
  }
  return [values[0], values[1], values[2], Math.round(values[3])];
}

/**
 * Reads a `#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb()` or `rgba()` colour. Anything else reads as a neutral grey, so a
 * mistyped colour shows up rather than making a node vanish.
 */
export function parseColor(color: string): Rgba {
  const known = parsed.get(color);
  if (known != null) {
    return known;
  }
  const text = color.trim().toLowerCase();
  const value =
    NAMED[text] ??
    (text.startsWith("#") ? parseHex(text.slice(1)) : parseFunction(text)) ??
    ([128, 128, 128, 255] as Rgba);
  parsed.set(color, value);
  return value;
}

export function withOpacity(color: Rgba, opacity: number): Rgba {
  return [color[0], color[1], color[2], Math.round(color[3] * opacity)];
}

export function resolveTheme(
  style: GraphStyle | undefined,
  base: Theme,
): Theme {
  return { ...base, ...style?.theme };
}

function lookup(data: Record<string, unknown> | undefined, path: string) {
  let current: unknown = data;
  const keys = path.split(".");
  for (let i = 0; i < keys.length; i += 1) {
    if (current == null || typeof current !== "object") {
      return undefined;
    }
    current = (current as Record<string, unknown>)[keys[i]];
  }
  return current;
}

function matches(rule: StyleRule, node: GraphNode, group: boolean): boolean {
  if (rule.group != null && rule.group !== group) {
    return false;
  }
  if (rule.where != null) {
    const paths = Object.keys(rule.where);
    for (let i = 0; i < paths.length; i += 1) {
      const path = paths[i];
      // `label` and `type` can be matched like data, since they are often lifted out of it.
      const value =
        lookup(node.data, path) ??
        (path === "label" || path === "name" ? node.label : undefined) ??
        (path === "type" ? node.type : undefined);
      if (value !== rule.where[path]) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Applies style rules to nodes. Rules are indexed by the type they name, so styling a graph costs little more than
 * one lookup per node however long the rule list is.
 */
export class StyleResolver {
  private byType = new Map<string, number[]>();

  private untyped: number[] = [];

  private rules: StyleRule[];

  constructor(rules: StyleRule[] = []) {
    this.rules = rules;
    rules.forEach((rule, position) => {
      if (rule.type == null) {
        this.untyped.push(position);
        return;
      }
      const types = Array.isArray(rule.type) ? rule.type : [rule.type];
      types.forEach((type) => {
        const list = this.byType.get(type);
        if (list != null) {
          list.push(position);
        } else {
          this.byType.set(type, [position]);
        }
      });
    });
  }

  resolve(node: GraphNode, group: boolean): NodeStyle {
    const typed = node.type != null ? this.byType.get(node.type) : undefined;
    const style: NodeStyle = {};
    // Walk both lists together so rules still apply in the order they were given.
    let t = 0;
    let u = 0;
    const typedCount = typed?.length ?? 0;
    while (t < typedCount || u < this.untyped.length) {
      const nextTyped = t < typedCount ? (typed as number[])[t] : Infinity;
      const nextUntyped = u < this.untyped.length ? this.untyped[u] : Infinity;
      const position = Math.min(nextTyped, nextUntyped);
      if (position === nextTyped) {
        t += 1;
      } else {
        u += 1;
      }
      const rule = this.rules[position];
      if (matches(rule, node, group)) {
        Object.assign(style, rule.style);
      }
    }
    if (node.icon != null) {
      style.icon = node.icon;
    }
    return style;
  }
}
