/**
 * A node of the graph. A node that other nodes name as their `parent` is drawn as a box around them.
 */
export interface GraphNode {
  id: string;
  /** Id of the node this one sits inside. An id that is not in the graph is ignored. */
  parent?: string;
  label?: string;
  /** Matched by style rules, e.g. `lambda-function`. */
  type?: string;
  /** A spritesheet frame name or an image URL. Overrides the icon a style rule gives. */
  icon?: string;
  /** Start with the node hidden, along with everything inside it and every edge that touches any of them. */
  hidden?: boolean;
  /** Anything else known about the node. Style rules can match on it, and it is handed back in events. */
  data?: Record<string, unknown>;
}

export interface GraphEdge {
  id?: string;
  source: string;
  target: string;
  label?: string;
  data?: Record<string, unknown>;
}

export interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

/**
 * The element format of `@infrascan/cytoscape-serializer`, which stored graphs are written in.
 */
export type GraphElement =
  | { group: "nodes"; data: { id: string } & Record<string, unknown> }
  | {
      group: "edges";
      data: { source: string; target: string } & Record<string, unknown>;
    };

export type NodeShape = "circle" | "rounded" | "square";

export interface NodeStyle {
  /** A spritesheet frame name, or the URL of an image to load. */
  icon?: string;
  /** Fill of a node, or the tint of a box. Any `#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb()` or `rgba()` colour. */
  color?: string;
  borderColor?: string;
  shape?: NodeShape;
  /** Width and height of a node, in graph units. Boxes are sized by what they hold. */
  size?: number;
  /** How much of the node the icon covers, from 0 to 1. */
  iconScale?: number;
}

/**
 * Gives a style to the nodes it matches. Rules apply in order, and a later rule overrides an earlier one.
 */
export interface StyleRule {
  /** Matches nodes of this type, or of any of these types. Without it, the rule matches every type. */
  type?: string | string[];
  /** Matches nodes whose data holds these values, each key a dotted path such as `engine.type`. */
  where?: Record<string, string | number | boolean>;
  /** Matches only boxes (`true`) or only nodes that hold nothing (`false`). */
  group?: boolean;
  style: NodeStyle;
}

export interface Theme {
  background: string;
  /** The dots behind the graph. Transparent hides them. */
  grid: string;
  nodeFill: string;
  nodeBorder: string;
  nodeShape: NodeShape;
  nodeSize: number;
  /** Tints for boxes, by how deeply they are nested. Cycles when nesting is deeper than the list. */
  groupColors: string[];
  /** How strongly a box's tint fills it, from 0 to 1. */
  groupFillOpacity: number;
  groupBorderOpacity: number;
  groupRadius: number;
  edge: string;
  edgeWidth: number;
  /** Bend of the edges, as a fraction of their length. 0 draws straight lines. */
  edgeCurvature: number;
  /** Used for the hovered and selected node, and the edges that touch it. */
  accent: string;
  /** How visible everything else stays while a node is hovered or selected, from 0 to 1. */
  dimOpacity: number;
  label: string;
  /** Outline drawn behind label text so it stays readable over edges. */
  labelHalo: string;
  groupLabel: string;
  font: string;
  labelSize: number;
}

export interface GraphStyle {
  theme?: Partial<Theme>;
  rules?: StyleRule[];
}

/** A rectangle of a spritesheet image, in pixels. */
export interface SpriteFrame {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Spritesheet data as `@infrascan/spritesheet` writes it: the TexturePacker "JSON hash" layout, which other tools
 * also read and write.
 */
export interface SpritesheetData {
  frames: Record<string, { frame: SpriteFrame } | SpriteFrame>;
  meta: {
    /** Path of the image, relative to this data. */
    image?: string;
    size: { w: number; h: number };
    [key: string]: unknown;
  };
}

export interface LayoutOptions {
  /** Width over height the layout aims for in each box. */
  aspectRatio?: number;
  /** Room for a node and its label. */
  cellWidth?: number;
  labelHeight?: number;
  nodeGap?: number;
  /** Space between a row of connected nodes and the row they point at. */
  rankGap?: number;
  groupGap?: number;
  groupPadding?: number;
  /** Room at the top of a box for its title. */
  groupHeader?: number;
}
