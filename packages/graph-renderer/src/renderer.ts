import { IconAtlas, type SpritesheetSource } from "./atlas";
import { InstancedMesh } from "./gl/mesh";
import { Program } from "./gl/program";
import {
  ARROW_FRAGMENT,
  ARROW_VERTEX,
  EDGE_FRAGMENT,
  EDGE_VERTEX,
  GRID_FRAGMENT,
  GRID_VERTEX,
  RECT_FRAGMENT,
  RECT_VERTEX,
} from "./gl/shaders";
import { LabelLayer } from "./labels";
import {
  DEFAULT_LAYOUT,
  graphBounds,
  layoutGraph,
  refitAncestors,
} from "./layout";
import {
  buildModel,
  descendants,
  hiddenFrom,
  toGraphData,
  type GraphModel,
} from "./model";
import { SpatialGrid } from "./spatial";
import {
  StyleResolver,
  darkTheme,
  lightTheme,
  parseColor,
  resolveTheme,
  withOpacity,
  type Rgba,
} from "./style";
import type {
  GraphData,
  GraphEdge,
  GraphElement,
  GraphNode,
  GraphStyle,
  LayoutOptions,
  NodeStyle,
  Theme,
} from "./types";

export interface RendererOptions {
  style?: GraphStyle;
  /** The theme `style.theme` is applied over. Default: `dark`. */
  theme?: "dark" | "light" | Theme;
  spritesheets?: SpritesheetSource[];
  layout?: LayoutOptions;
  /**
   * Room to leave clear around the graph when fitting it in view, in pixels: one number for every side, or one per
   * side to keep the graph out from under controls laid over it. Default: 40.
   */
  padding?:
    | number
    | Partial<Record<"top" | "right" | "bottom" | "left", number>>;
  /** Whether nodes can be dragged, and boxes dragged by their title. Default: `true`. */
  draggable?: boolean;
  maxZoom?: number;
}

export interface NodeConnection {
  edge: GraphEdge;
  node: GraphNode;
}

export interface NodeDetails {
  node: GraphNode;
  /** The boxes the node sits in, outermost first. */
  ancestors: GraphNode[];
  children: GraphNode[];
  incoming: NodeConnection[];
  outgoing: NodeConnection[];
}

export interface RendererEvents {
  /** The selected node changed. `null` when the selection was cleared. */
  select: GraphNode | null;
  /** The node under the pointer changed. */
  hover: GraphNode | null;
  /** The graph was clicked or tapped, without dragging. Fires before the click changes the selection. */
  click: GraphClick;
  /** The graph was double-clicked. Fires before the view moves to the node. */
  dblclick: GraphClick;
  /** Nodes were hidden or shown. Carries the nodes now hidden by name. */
  hidden: GraphNode[];
}

export interface GraphClick {
  /** The node or box that was clicked, or `null` for the background. */
  node: GraphNode | null;
  /** Where the click landed, in the graph's own coordinates. */
  x: number;
  y: number;
  /** The browser's event, for the pointer's place on the page and the keys held down. */
  originalEvent: MouseEvent;
  /**
   * Stops the renderer's own response: selecting the node for a click, moving the view for a double-click.
   */
  preventDefault(): void;
}

export interface HideOptions {
  /**
   * Lay the graph out again without the hidden nodes, which closes the gaps they leave. On unless set to `false`,
   * which keeps every node where it is.
   */
  layout?: boolean;
}

type Listener<T> = (value: T) => void;

/** How a node is drawn: as usual, faded, lit as a neighbour of the node in focus, or lit as that node. */
const NORMAL = 0;
const DIMMED = 1;
const LIT = 2;
const FOCUSED = 3;

const RECT_STRIDE = 56;
const EDGE_STRIDE = 32;
const CURVE_SEGMENTS = 12;
const DRAG_THRESHOLD = 4;
/**
 * How many times larger than the view the area chosen for drawing may be before it is chosen again. A fresh choice
 * covers four times the view.
 */
const CULL_SLACK = 12;

/** How far from its corner a self-loop leaves and returns, as a share of the node's smaller side. */
const SELF_LOOP_SPAN = 0.36;

/** The most that distance can be, so a loop on a large box stays a loop and not an arc across it. */
const SELF_LOOP_MOST = 22;

/** How far a self-loop swings out, in lengths of the line between its two ends. */
const SELF_LOOP_BEND = 2.1;

/** Border colours for nodes with no icon, so that types can still be told apart. */
const TYPE_COLORS = [
  "#5b9dff",
  "#2dd4bf",
  "#f59e0b",
  "#f472b6",
  "#a78bfa",
  "#84cc16",
  "#fb7185",
  "#38bdf8",
];

function hash(text: string): number {
  let value = 0;
  for (let i = 0; i < text.length; i += 1) {
    value = (Math.imul(value, 31) + text.charCodeAt(i)) % 2147483647;
  }
  return Math.abs(value);
}

interface Camera {
  x: number;
  y: number;
  zoom: number;
}

interface Batch {
  page: number;
  first: number;
  count: number;
}

interface Drag {
  pointer: number;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  /** The node being moved, or -1 when the view is. */
  node: number;
  moving: number[];
  moved: boolean;
}

/**
 * Draws a graph into an element with WebGL, and handles panning, zooming, hovering, selecting and dragging.
 */
export class GraphRenderer {
  readonly container: HTMLElement;

  private canvas: HTMLCanvasElement;

  private gl: WebGL2RenderingContext;

  private labels: LabelLayer;

  private atlas: IconAtlas;

  private blankTexture: WebGLTexture;

  private rectProgram: Program;

  private edgeProgram: Program;

  private arrowProgram: Program;

  private gridProgram: Program;

  private groupMesh: InstancedMesh;

  private nodeMesh: InstancedMesh;

  private edgeMesh: InstancedMesh;

  private arrowMesh: InstancedMesh;

  private options: RendererOptions;

  private layoutOptions: Required<LayoutOptions>;

  private theme: Theme;

  private resolver: StyleResolver;

  private model: GraphModel = buildModel({ nodes: [], edges: [] });

  private styles: NodeStyle[] = [];

  private groups: number[] = [];

  private leaves: number[] = [];

  private batches: Batch[] = [];

  /** What is drawn: the rows of each buffer that are in or near the view. */
  private visible = {
    groups: 0,
    edges: 0,
    batches: [] as Batch[],
    /** The part of the graph the rows were chosen for. */
    left: 0,
    top: 0,
    right: 0,
    bottom: 0,
    /** Whether that part is the whole graph, so nothing was left out. */
    everything: false,
    stale: true,
  };

  /** For each edge, the rectangle its curve stays inside: left, top, right, bottom. */
  private edgeBox = new Float32Array(0);

  private visibleRects = new ArrayBuffer(0);

  private visibleEdges = new ArrayBuffer(0);

  private bounds = { x: 0, y: 0, width: 0, height: 0 };

  private nodeState = new Uint8Array(0);

  private edgeState = new Uint8Array(0);

  private edgeCurve = new Float32Array(0);

  /** 1 for each node hidden by name. `model.hidden` adds to these everything inside them. */
  private hiddenOwn = new Uint8Array(0);

  /** 1 for each node the layout has given a position. A node hidden from the start has none until it is shown. */
  private placed = new Uint8Array(0);

  /** How many edges are in `edgeData`: all but those that touch a hidden node. */
  private edgeRows = 0;

  private grid = new SpatialGrid();

  private camera: Camera = { x: 0, y: 0, zoom: 1 };

  private width = 1;

  private height = 1;

  private dpr = 1;

  private hovered = -1;

  private selected = -1;

  private drag: Drag | undefined;

  private pointers = new Map<number, { x: number; y: number }>();

  private pinch: { distance: number; x: number; y: number } | undefined;

  private frame = 0;

  private animation = 0;

  private buffersStale = true;

  private iconsStale = true;

  private destroyed = false;

  private observer: ResizeObserver | undefined;

  private listeners: {
    [K in keyof RendererEvents]: Set<Listener<RendererEvents[K]>>;
  } = {
    select: new Set(),
    hover: new Set(),
    click: new Set(),
    dblclick: new Set(),
    hidden: new Set(),
  };

  private rectData = new ArrayBuffer(0);

  private edgeData = new ArrayBuffer(0);

  constructor(container: HTMLElement, options: RendererOptions = {}) {
    this.container = container;
    this.options = options;
    this.layoutOptions = { ...DEFAULT_LAYOUT, ...options.layout };
    this.theme = this.baseTheme();
    this.resolver = new StyleResolver(options.style?.rules);

    if (getComputedStyle(container).position === "static") {
      // eslint-disable-next-line no-param-reassign
      container.style.position = "relative";
    }
    this.canvas = document.createElement("canvas");
    this.canvas.style.cssText =
      "position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;outline:none";
    container.appendChild(this.canvas);
    const gl = this.canvas.getContext("webgl2", {
      antialias: false,
      alpha: false,
      powerPreference: "high-performance",
    });
    if (gl == null) {
      throw new Error(
        "This browser cannot draw the graph: WebGL 2 is not available.",
      );
    }
    this.gl = gl;
    this.labels = new LabelLayer(container);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.DEPTH_TEST);

    this.rectProgram = new Program(gl, RECT_VERTEX, RECT_FRAGMENT);
    this.edgeProgram = new Program(gl, EDGE_VERTEX, EDGE_FRAGMENT);
    this.arrowProgram = new Program(gl, ARROW_VERTEX, ARROW_FRAGMENT);
    this.gridProgram = new Program(gl, GRID_VERTEX, GRID_FRAGMENT);

    const quad = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
    const rectAttributes = [
      { location: 1, size: 2, type: gl.FLOAT, offset: 0 },
      { location: 2, size: 2, type: gl.FLOAT, offset: 8 },
      { location: 3, size: 4, type: gl.FLOAT, offset: 16 },
      { location: 4, size: 4, type: gl.FLOAT, offset: 32 },
      { location: 5, size: 4, type: gl.UNSIGNED_BYTE, offset: 48 },
      { location: 6, size: 4, type: gl.UNSIGNED_BYTE, offset: 52 },
    ];
    this.groupMesh = new InstancedMesh(
      gl,
      quad,
      gl.TRIANGLE_STRIP,
      RECT_STRIDE,
      rectAttributes,
    );
    this.nodeMesh = new InstancedMesh(
      gl,
      quad,
      gl.TRIANGLE_STRIP,
      RECT_STRIDE,
      rectAttributes,
    );
    const strip = new Float32Array((CURVE_SEGMENTS + 1) * 4);
    for (let i = 0; i <= CURVE_SEGMENTS; i += 1) {
      strip.set([i / CURVE_SEGMENTS, -1, i / CURVE_SEGMENTS, 1], i * 4);
    }
    const edgeAttributes = [
      { location: 1, size: 2, type: gl.FLOAT, offset: 0 },
      { location: 2, size: 2, type: gl.FLOAT, offset: 8 },
      { location: 3, size: 2, type: gl.FLOAT, offset: 16 },
      { location: 4, size: 4, type: gl.UNSIGNED_BYTE, offset: 24 },
      { location: 5, size: 1, type: gl.FLOAT, offset: 28 },
    ];
    this.edgeMesh = new InstancedMesh(
      gl,
      strip,
      gl.TRIANGLE_STRIP,
      EDGE_STRIDE,
      edgeAttributes,
    );
    this.arrowMesh = new InstancedMesh(
      gl,
      new Float32Array([0, -1, 1, -1, 0, 1, 1, 1]),
      gl.TRIANGLE_STRIP,
      EDGE_STRIDE,
      edgeAttributes,
      this.edgeMesh,
    );

    this.blankTexture = gl.createTexture() as WebGLTexture;
    gl.bindTexture(gl.TEXTURE_2D, this.blankTexture);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array(4),
    );
    this.atlas = new IconAtlas(gl);
    this.atlas.onChange = () => {
      this.iconsStale = true;
      this.buffersStale = true;
      this.requestFrame();
    };
    (options.spritesheets ?? []).forEach((sheet) => {
      this.addSpritesheet(sheet).catch((error: Error) =>
        console.warn(error.message),
      );
    });

    this.bindInput();
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(container);
    this.resize();
  }

  // ---------------------------------------------------------------- content

  /**
   * Shows a graph, replacing any shown before, and fits it in view. Takes graph data, or the elements
   * `@infrascan/cytoscape-serializer` writes.
   */
  setGraph(input: GraphData | GraphElement[]) {
    this.model = buildModel(toGraphData(input));
    this.hiddenOwn = Uint8Array.from(this.model.nodes, (node) =>
      node.hidden ? 1 : 0,
    );
    this.placed = new Uint8Array(this.model.nodes.length);
    this.hovered = -1;
    this.selected = -1;
    this.applyStyles();
    this.layout();
    this.indexGraph();
    this.fit({ animate: false });
  }

  /**
   * Replaces the style rules and theme overrides. Nodes keep their positions unless a rule changes their size.
   */
  setStyle(style: GraphStyle | undefined) {
    this.options.style = style;
    this.resolver = new StyleResolver(style?.rules);
    this.theme = this.baseTheme();
    this.restyle();
  }

  setTheme(theme: "dark" | "light" | Theme) {
    this.options.theme = theme;
    this.theme = this.baseTheme();
    this.restyle();
  }

  getTheme(): Theme {
    return this.theme;
  }

  addSpritesheet(source: SpritesheetSource): Promise<void> {
    return this.atlas.addSpritesheet(source);
  }

  private baseTheme(): Theme {
    const { theme } = this.options;
    let base = darkTheme;
    if (theme === "light") {
      base = lightTheme;
    } else if (theme != null && typeof theme === "object") {
      base = theme;
    }
    return resolveTheme(this.options.style, base);
  }

  private layout() {
    layoutGraph(this.model, this.layoutOptions);
    for (let i = 0; i < this.placed.length; i += 1) {
      if (this.model.hidden[i] === 0) {
        this.placed[i] = 1;
      }
    }
  }

  private restyle() {
    const sizes = Array.from(this.model.w);
    this.applyStyles();
    const resized = this.leaves.some(
      (node) => this.model.w[node] !== sizes[node],
    );
    if (resized) {
      this.layout();
      this.indexGraph();
    }
    this.labels.reset();
    // Styling starts every node off unlit, so light the selection again.
    this.updateStates();
  }

  /**
   * Works out each node's style, and gives nodes that are not boxes the size their style asks for.
   */
  private applyStyles() {
    const { model } = this;
    const count = model.nodes.length;
    this.styles = new Array(count);
    this.groups = [];
    this.leaves = [];
    for (let i = 0; i < count; i += 1) {
      const group = model.children[i].length > 0;
      const style = this.resolver.resolve(model.nodes[i], group);
      this.styles[i] = style;
      const shown = model.hidden[i] === 0;
      if (group) {
        if (shown) {
          this.groups.push(i);
        }
      } else {
        if (shown) {
          this.leaves.push(i);
        }
        const size = style.size ?? this.theme.nodeSize;
        model.w[i] = size;
        model.h[i] = size;
      }
    }
    // Boxes are drawn outermost first, so that the boxes inside them are drawn on top.
    this.groups.sort((a, b) => model.depth[a] - model.depth[b]);
    this.nodeState = new Uint8Array(count);
    this.edgeState = new Uint8Array(model.edges.length);
    this.iconsStale = true;
    this.buffersStale = true;
  }

  private indexGraph() {
    const { model } = this;
    this.grid.build(model, this.leaves);
    // Edges between the same two nodes are bent by different amounts so that each can be seen.
    const seen = new Map<number, number>();
    const count = model.nodes.length;
    this.edgeCurve = new Float32Array(model.edges.length);
    for (let e = 0; e < model.edges.length; e += 1) {
      const a = model.edgeSource[e];
      const b = model.edgeTarget[e];
      // Bending is measured from source to target, so an edge back the other way already bends to the other side.
      const key = a * count + b;
      const repeat = seen.get(key) ?? 0;
      seen.set(key, repeat + 1);
      // An edge from a node to itself leaves and returns at one corner, and each further one loops wider.
      this.edgeCurve[e] =
        a === b
          ? -(SELF_LOOP_BEND + repeat * 0.9)
          : this.theme.edgeCurvature + repeat * 0.09;
    }
    this.labels.reset();
    this.updateStates();
    this.buffersStale = true;
    this.requestFrame();
  }

  // ---------------------------------------------------------------- queries

  getNode(id: string): GraphNode | undefined {
    const index = this.model.index.get(id);
    return index != null ? this.model.nodes[index] : undefined;
  }

  get nodes(): GraphNode[] {
    return this.model.nodes;
  }

  get edges(): GraphEdge[] {
    return this.model.edges;
  }

  // ----------------------------------------------------------------- hiding

  /**
   * Hides nodes. A hidden node is not drawn and cannot be picked, and neither can anything inside it or any edge
   * that touches one of them. Hidden nodes stay in the graph: `show` brings them back.
   *
   * The rest of the graph is laid out again to close the gaps, which also undoes any dragging. Pass
   * `layout: false` to leave every node where it is instead.
   */
  hide(ids: string | Iterable<string>, options: HideOptions = {}) {
    this.mark(ids, 1, options);
  }

  /**
   * Shows nodes that were hidden, or all of them when no ids are given. A node inside a hidden box stays out of
   * sight until the box is shown too.
   */
  show(ids?: string | Iterable<string>, options: HideOptions = {}) {
    this.mark(ids ?? this.model.index.keys(), 0, options);
  }

  /**
   * Hides exactly these nodes, and shows every other.
   */
  setHidden(ids: Iterable<string>, options: HideOptions = {}) {
    const next = new Uint8Array(this.hiddenOwn.length);
    Array.from(ids).forEach((id) => {
      const index = this.model.index.get(id);
      if (index != null) {
        next[index] = 1;
      }
    });
    this.applyHidden(next, options);
  }

  /**
   * Whether a node is out of sight: hidden itself, or inside a hidden box.
   */
  isHidden(id: string): boolean {
    const index = this.model.index.get(id);
    return index != null && this.model.hidden[index] === 1;
  }

  /**
   * The nodes hidden by name. Those out of sight only because they are inside one of these are not listed.
   */
  get hidden(): GraphNode[] {
    return this.model.nodes.filter((_, index) => this.hiddenOwn[index] === 1);
  }

  private mark(
    ids: string | Iterable<string>,
    value: 0 | 1,
    options: HideOptions,
  ) {
    const next = this.hiddenOwn.slice();
    (typeof ids === "string" ? [ids] : Array.from(ids)).forEach((id) => {
      const index = this.model.index.get(id);
      if (index != null) {
        next[index] = value;
      }
    });
    this.applyHidden(next, options);
  }

  private applyHidden(own: Uint8Array, options: HideOptions) {
    const { model } = this;
    const hidden = hiddenFrom(model, own);
    this.hiddenOwn = own;
    if (hidden.every((value, index) => value === model.hidden[index])) {
      return;
    }
    model.hidden = hidden;
    // A node with no position yet has to be given one, whatever was asked for.
    const unplaced = hidden.some(
      (value, index) => value === 0 && this.placed[index] === 0,
    );
    const { hovered, selected } = this;
    const states = this.nodeState;
    this.applyStyles();
    this.nodeState = states;
    if (options.layout !== false || unplaced) {
      this.layout();
    }
    if (hovered !== -1 && hidden[hovered] === 1) {
      this.hovered = -1;
      this.canvas.style.cursor = "";
      this.emit("hover", null);
    }
    if (selected !== -1 && hidden[selected] === 1) {
      this.selected = -1;
      this.emit("select", null);
    }
    this.indexGraph();
    this.camera.zoom = this.clampZoom(this.camera.zoom);
    this.emit("hidden", this.hidden);
  }

  /**
   * What surrounds a node: the boxes it is in, what it holds, and what it connects to. Hidden nodes are left out.
   */
  describe(id: string): NodeDetails | undefined {
    const { model } = this;
    const index = model.index.get(id);
    if (index == null) {
      return undefined;
    }
    const ancestors: GraphNode[] = [];
    for (let at = model.parent[index]; at !== -1; at = model.parent[at]) {
      ancestors.unshift(model.nodes[at]);
    }
    const incoming: NodeConnection[] = [];
    const outgoing: NodeConnection[] = [];
    for (
      let i = model.incidentStart[index];
      i < model.incidentStart[index + 1];
      i += 1
    ) {
      const e = model.incident[i];
      if (
        model.hidden[model.edgeSource[e]] === 1 ||
        model.hidden[model.edgeTarget[e]] === 1
      ) {
        // eslint-disable-next-line no-continue -- an edge to a hidden node is hidden with it
        continue;
      }
      if (model.edgeSource[e] === index) {
        outgoing.push({
          edge: model.edges[e],
          node: model.nodes[model.edgeTarget[e]],
        });
      } else {
        incoming.push({
          edge: model.edges[e],
          node: model.nodes[model.edgeSource[e]],
        });
      }
    }
    return {
      node: model.nodes[index],
      ancestors,
      children: model.children[index]
        .filter((child) => model.hidden[child] === 0)
        .map((child) => model.nodes[child]),
      incoming,
      outgoing,
    };
  }

  on<K extends keyof RendererEvents>(
    event: K,
    listener: Listener<RendererEvents[K]>,
  ): () => void {
    this.listeners[event].add(listener);
    return () => {
      this.listeners[event].delete(listener);
    };
  }

  private emit<K extends keyof RendererEvents>(
    event: K,
    value: RendererEvents[K],
  ) {
    this.listeners[event].forEach((listener) => listener(value));
  }

  // ----------------------------------------------------------------- camera

  /**
   * Moves the view to show the whole graph.
   */
  fit(options: { animate?: boolean } = {}) {
    const bounds = graphBounds(this.model);
    this.showRectangle(
      bounds.x,
      bounds.y,
      bounds.width,
      bounds.height,
      options.animate ?? true,
    );
  }

  /**
   * Moves the view to a node. A box is shown whole; any other node is shown with its surroundings.
   */
  focus(id: string, options: { animate?: boolean } = {}) {
    const index = this.model.index.get(id);
    if (index == null || this.model.hidden[index] === 1) {
      return;
    }
    const { model } = this;
    const group = model.children[index].length > 0;
    const margin = group ? 0 : 260;
    this.showRectangle(
      model.x[index] - model.w[index] / 2 - margin,
      model.y[index] - model.h[index] / 2 - margin,
      model.w[index] + margin * 2,
      model.h[index] + margin * 2,
      options.animate ?? true,
    );
  }

  zoomBy(factor: number) {
    const target = this.clampZoom(this.camera.zoom * factor);
    this.animateTo({ x: this.camera.x, y: this.camera.y, zoom: target }, 160);
  }

  /**
   * Selects a node, lighting it and what it connects to, or clears the selection with `null`.
   */
  select(id: string | null) {
    const index = id != null ? this.model.index.get(id) ?? -1 : -1;
    this.setSelected(
      index !== -1 && this.model.hidden[index] === 1 ? -1 : index,
    );
  }

  private showRectangle(
    x: number,
    y: number,
    width: number,
    height: number,
    animate: boolean,
  ) {
    const { padding } = this.options;
    const side = (name: "top" | "right" | "bottom" | "left") =>
      (typeof padding === "object" ? padding[name] : padding) ?? 40;
    const roomX = Math.max(this.width - side("left") - side("right"), 50);
    const roomY = Math.max(this.height - side("top") - side("bottom"), 50);
    const zoom = Math.max(
      1e-4,
      Math.min(1.25, roomX / Math.max(width, 1), roomY / Math.max(height, 1)),
    );
    // The rectangle is centred in the room left by the padding, which is off centre when the sides differ.
    const target = {
      x: x + width / 2 - (side("left") - side("right")) / 2 / zoom,
      y: y + height / 2 - (side("top") - side("bottom")) / 2 / zoom,
      zoom,
    };
    if (animate) {
      this.animateTo(target, 320);
    } else {
      cancelAnimationFrame(this.animation);
      this.camera = target;
      this.requestFrame();
    }
  }

  private clampZoom(zoom: number): number {
    const bounds = graphBounds(this.model);
    const whole = Math.min(
      this.width / Math.max(bounds.width, 1),
      this.height / Math.max(bounds.height, 1),
    );
    const least = Math.min(whole * 0.4, 0.5);
    return Math.min(this.options.maxZoom ?? 4, Math.max(least, zoom));
  }

  private animateTo(target: Camera, duration: number) {
    cancelAnimationFrame(this.animation);
    const from = { ...this.camera };
    const started = performance.now();
    const step = (now: number) => {
      const progress = Math.min(1, (now - started) / duration);
      const eased = 1 - (1 - progress) ** 3;
      // Zoom is eased in powers, so zooming looks as fast at the start as at the end.
      this.camera = {
        x: from.x + (target.x - from.x) * eased,
        y: from.y + (target.y - from.y) * eased,
        zoom: from.zoom * (target.zoom / from.zoom) ** eased,
      };
      this.requestFrame();
      if (progress < 1 && !this.destroyed) {
        this.animation = requestAnimationFrame(step);
      }
    };
    this.animation = requestAnimationFrame(step);
  }

  private toWorld(clientX: number, clientY: number): { x: number; y: number } {
    const box = this.canvas.getBoundingClientRect();
    return {
      x:
        this.camera.x +
        (clientX - box.left - this.width / 2) / this.camera.zoom,
      y:
        this.camera.y +
        (clientY - box.top - this.height / 2) / this.camera.zoom,
    };
  }

  private zoomAt(clientX: number, clientY: number, factor: number) {
    const before = this.toWorld(clientX, clientY);
    const zoom = this.clampZoom(this.camera.zoom * factor);
    cancelAnimationFrame(this.animation);
    this.camera.zoom = zoom;
    const after = this.toWorld(clientX, clientY);
    this.camera.x += before.x - after.x;
    this.camera.y += before.y - after.y;
    this.requestFrame();
  }

  // ------------------------------------------------------------------ input

  /**
   * The node at a point of the graph: a node if one is there, otherwise the innermost box around the point.
   */
  private pick(x: number, y: number): number {
    const { model } = this;
    let found = -1;
    this.grid.query(x, y, x, y, this.theme.nodeSize * 2, (node) => {
      if (
        Math.abs(x - model.x[node]) <= model.w[node] / 2 + 2 &&
        Math.abs(y - model.y[node]) <= model.h[node] / 2 + 2
      ) {
        found = node;
        return false;
      }
      return true;
    });
    if (found !== -1) {
      return found;
    }
    for (let i = this.groups.length - 1; i >= 0; i -= 1) {
      const node = this.groups[i];
      if (
        Math.abs(x - model.x[node]) <= model.w[node] / 2 &&
        Math.abs(y - model.y[node]) <= model.h[node] / 2
      ) {
        return node;
      }
    }
    return -1;
  }

  private bindInput() {
    const { canvas } = this;
    canvas.addEventListener("pointerdown", this.onPointerDown);
    canvas.addEventListener("pointermove", this.onPointerMove);
    canvas.addEventListener("pointerup", this.onPointerUp);
    canvas.addEventListener("pointercancel", this.onPointerUp);
    canvas.addEventListener("pointerleave", this.onPointerLeave);
    canvas.addEventListener("wheel", this.onWheel, { passive: false });
    canvas.addEventListener("dblclick", this.onDoubleClick);
  }

  private onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) {
      return;
    }
    this.canvas.setPointerCapture(event.pointerId);
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (this.pointers.size === 2) {
      this.drag = undefined;
      this.pinch = this.measurePinch();
      return;
    }
    const { model } = this;
    const world = this.toWorld(event.clientX, event.clientY);
    const hit = this.pick(world.x, world.y);
    let node = -1;
    if (hit !== -1 && this.options.draggable !== false) {
      const group = model.children[hit].length > 0;
      // A box moves only when held by its title: anywhere else on it moves the view, since in most graphs
      // everything is inside some box.
      const onTitle =
        world.y <
        model.y[hit] - model.h[hit] / 2 + this.layoutOptions.groupHeader;
      if (!group || onTitle) {
        node = hit;
      }
    }
    this.drag = {
      pointer: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      node,
      moving: node !== -1 ? [node, ...descendants(model, node)] : [],
      moved: false,
    };
  };

  private onPointerMove = (event: PointerEvent) => {
    if (this.pointers.has(event.pointerId)) {
      this.pointers.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      });
    }
    if (this.pinch != null && this.pointers.size >= 2) {
      const now = this.measurePinch();
      this.camera.x -= (now.x - this.pinch.x) / this.camera.zoom;
      this.camera.y -= (now.y - this.pinch.y) / this.camera.zoom;
      this.zoomAt(
        now.x,
        now.y,
        now.distance / Math.max(this.pinch.distance, 1),
      );
      this.pinch = now;
      return;
    }
    const { drag } = this;
    if (drag == null || drag.pointer !== event.pointerId) {
      if (event.pointerType === "mouse") {
        const world = this.toWorld(event.clientX, event.clientY);
        this.setHovered(this.pick(world.x, world.y));
      }
      return;
    }
    if (
      !drag.moved &&
      Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) <
        DRAG_THRESHOLD
    ) {
      return;
    }
    const dx = (event.clientX - drag.lastX) / this.camera.zoom;
    const dy = (event.clientY - drag.lastY) / this.camera.zoom;
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    if (!drag.moved) {
      drag.moved = true;
      cancelAnimationFrame(this.animation);
      this.canvas.style.cursor = "grabbing";
    }
    if (drag.node === -1) {
      this.camera.x -= dx;
      this.camera.y -= dy;
    } else {
      const { model } = this;
      for (let i = 0; i < drag.moving.length; i += 1) {
        model.x[drag.moving[i]] += dx;
        model.y[drag.moving[i]] += dy;
      }
      refitAncestors(model, drag.node, this.layoutOptions);
      this.buffersStale = true;
    }
    this.requestFrame();
  };

  private onPointerUp = (event: PointerEvent) => {
    this.pointers.delete(event.pointerId);
    if (this.pointers.size < 2) {
      this.pinch = undefined;
    }
    const { drag } = this;
    if (drag == null || drag.pointer !== event.pointerId) {
      return;
    }
    this.drag = undefined;
    this.canvas.style.cursor = "";
    if (!drag.moved) {
      if (event.type === "pointerup") {
        const hit = this.announce("click", event);
        if (hit != null) {
          this.setSelected(hit);
        }
      }
    } else if (drag.node !== -1) {
      this.grid.build(this.model, this.leaves);
    }
  };

  private onPointerLeave = () => {
    if (this.drag == null) {
      this.setHovered(-1);
    }
  };

  private onWheel = (event: WheelEvent) => {
    event.preventDefault();
    let delta = event.deltaY;
    if (event.deltaMode === 1) {
      delta *= 16;
    }
    // A pinch on a trackpad arrives as a wheel event with the control key set, in much smaller steps.
    const speed = event.ctrlKey ? 0.01 : 0.0016;
    this.zoomAt(event.clientX, event.clientY, Math.exp(-delta * speed));
  };

  private onDoubleClick = (event: MouseEvent) => {
    const hit = this.announce("dblclick", event);
    if (hit == null) {
      return;
    }
    if (hit !== -1) {
      this.focus(this.model.nodes[hit].id);
    } else {
      this.fit();
    }
  };

  /**
   * Tells listeners about a click, and returns the node under it, or `undefined` if a listener asked for the
   * renderer to do nothing more about it.
   */
  private announce(
    name: "click" | "dblclick",
    event: MouseEvent,
  ): number | undefined {
    const { model } = this;
    const world = this.toWorld(event.clientX, event.clientY);
    const hit = this.pick(world.x, world.y);
    const node = hit !== -1 ? model.nodes[hit] : null;
    let prevented = false;
    this.emit(name, {
      node,
      x: world.x,
      y: world.y,
      originalEvent: event,
      preventDefault: () => {
        prevented = true;
      },
    });
    if (prevented) {
      return undefined;
    }
    // A listener may have changed the graph or hidden the node.
    if (node == null) {
      return -1;
    }
    const now = this.model.index.get(node.id);
    return this.model === model && now != null && model.hidden[now] === 0
      ? now
      : undefined;
  }

  private measurePinch() {
    const [a, b] = Array.from(this.pointers.values());
    return {
      distance: Math.hypot(a.x - b.x, a.y - b.y),
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
    };
  }

  private setHovered(node: number) {
    if (node === this.hovered) {
      return;
    }
    const before = this.focusNode();
    this.hovered = node;
    this.canvas.style.cursor = node !== -1 ? "pointer" : "";
    // Moving between boxes changes what is hovered but not what is lit, and then there is nothing to redraw.
    if (this.focusNode() !== before) {
      this.updateStates();
    }
    this.emit("hover", node !== -1 ? this.model.nodes[node] : null);
  }

  private setSelected(node: number) {
    if (node === this.selected) {
      return;
    }
    this.selected = node;
    this.updateStates();
    this.emit("select", node !== -1 ? this.model.nodes[node] : null);
  }

  /**
   * The node whose connections are lit: the hovered node, or else the selected one. Hovering a box does not count,
   * since the pointer is nearly always over some box and the picture would never settle.
   */
  private focusNode(): number {
    const { hovered } = this;
    return hovered !== -1 && this.model.children[hovered].length === 0
      ? hovered
      : this.selected;
  }

  /**
   * Decides how each node and edge is drawn, given the node in focus.
   * That node and everything it connects to are lit, and the rest fades. With a box in focus, the edges that cross
   * its border are lit, which shows what the things inside it talk to outside it.
   */
  private updateStates() {
    const { model, nodeState, edgeState } = this;
    const focus = this.focusNode();
    this.buffersStale = true;
    this.requestFrame();
    if (focus === -1) {
      nodeState.fill(NORMAL);
      edgeState.fill(NORMAL);
      return;
    }
    edgeState.fill(DIMMED);
    for (let i = 0; i < nodeState.length; i += 1) {
      nodeState[i] = model.children[i].length > 0 ? NORMAL : DIMMED;
    }
    const inside = new Uint8Array(nodeState.length);
    inside[focus] = 1;
    const within = descendants(model, focus);
    for (let i = 0; i < within.length; i += 1) {
      inside[within[i]] = 1;
      nodeState[within[i]] = NORMAL;
    }
    const members = [focus, ...within];
    for (let m = 0; m < members.length; m += 1) {
      const node = members[m];
      for (
        let i = model.incidentStart[node];
        i < model.incidentStart[node + 1];
        i += 1
      ) {
        const e = model.incident[i];
        const other =
          model.edgeSource[e] === node
            ? model.edgeTarget[e]
            : model.edgeSource[e];
        if (model.hidden[other] === 1 || model.hidden[node] === 1) {
          // eslint-disable-next-line no-continue -- a hidden edge lights nothing
          continue;
        }
        if (inside[other] === 0) {
          edgeState[e] = LIT;
          nodeState[other] = LIT;
          if (nodeState[node] !== FOCUSED) {
            nodeState[node] = LIT;
          }
        } else if (members.length === 1 || node === focus) {
          edgeState[e] = LIT;
        } else {
          edgeState[e] = NORMAL;
        }
      }
    }
    nodeState[focus] = FOCUSED;
  }

  // ---------------------------------------------------------------- buffers

  private nodeColors(node: number, group: boolean): [Rgba, Rgba] {
    const { theme, model } = this;
    const style = this.styles[node];
    if (group) {
      const tint = parseColor(
        style.color ??
          theme.groupColors[model.depth[node] % theme.groupColors.length],
      );
      return [
        withOpacity(tint, theme.groupFillOpacity),
        style.borderColor != null
          ? parseColor(style.borderColor)
          : withOpacity(tint, theme.groupBorderOpacity),
      ];
    }
    const fill = parseColor(style.color ?? theme.nodeFill);
    if (style.borderColor != null) {
      return [fill, parseColor(style.borderColor)];
    }
    if (style.icon != null || style.color != null) {
      return [fill, parseColor(theme.nodeBorder)];
    }
    const type = model.nodes[node].type ?? "";
    return [fill, parseColor(TYPE_COLORS[hash(type) % TYPE_COLORS.length])];
  }

  /* eslint-disable no-param-reassign -- these methods exist to fill the arrays they are handed */
  private writeRects(
    order: number[],
    group: boolean,
    floats: Float32Array,
    bytes: Uint8Array,
    first: number,
  ) {
    const { model, theme } = this;
    for (let i = 0; i < order.length; i += 1) {
      const node = order[i];
      const style = this.styles[node];
      const at = (first + i) * (RECT_STRIDE / 4);
      const halfW = model.w[node] / 2;
      const halfH = model.h[node] / 2;
      floats[at] = model.x[node];
      floats[at + 1] = model.y[node];
      floats[at + 2] = halfW;
      floats[at + 3] = halfH;
      let radius = theme.groupRadius;
      let iconScale = 0;
      if (!group) {
        const shape = style.shape ?? theme.nodeShape;
        radius = 0;
        if (shape === "circle") {
          radius = halfW;
        } else if (shape === "rounded") {
          radius = halfW * 0.42;
        }
        const location =
          style.icon != null ? this.atlas.locate(style.icon) : undefined;
        if (location != null) {
          iconScale = style.iconScale ?? 0.68;
          floats[at + 8] = location.u0;
          floats[at + 9] = location.v0;
          floats[at + 10] = location.u1;
          floats[at + 11] = location.v1;
        }
      }
      floats[at + 4] = radius;
      floats[at + 5] = (group ? 1.25 : 1.5) * this.dpr;
      floats[at + 6] = iconScale;
      floats[at + 7] = this.nodeState[node];
      const [fill, border] = this.nodeColors(node, group);
      const byte = (first + i) * RECT_STRIDE + 48;
      bytes.set(fill, byte);
      bytes.set(border, byte + 4);
    }
  }

  /* eslint-enable no-param-reassign */

  /**
   * Sorts nodes by the texture their icon is in, so each texture's nodes can be drawn in one call.
   */
  private sortLeaves() {
    const page = new Map<number, number>();
    this.leaves.forEach((node) => {
      const { icon } = this.styles[node];
      const location = icon != null ? this.atlas.locate(icon) : undefined;
      page.set(node, location?.page ?? -1);
    });
    this.leaves.sort(
      (a, b) => (page.get(a) as number) - (page.get(b) as number) || a - b,
    );
    this.batches = [];
    this.leaves.forEach((node, i) => {
      const last = this.batches[this.batches.length - 1];
      if (last != null && last.page === page.get(node)) {
        last.count += 1;
      } else {
        this.batches.push({
          page: page.get(node) as number,
          first: i,
          count: 1,
        });
      }
    });
    this.iconsStale = false;
  }

  /**
   * Where an edge meets a node, coming from the direction of (`towardX`, `towardY`): on the border of a box, or
   * just outside any other node.
   */
  private anchor(
    node: number,
    towardX: number,
    towardY: number,
    out: number[],
  ) {
    const { model } = this;
    const dx = towardX - model.x[node];
    const dy = towardY - model.y[node];
    const halfW = model.w[node] / 2;
    const halfH = model.h[node] / 2;
    let scale: number;
    if (model.children[node].length > 0) {
      scale = Math.min(
        halfW / Math.max(Math.abs(dx), 1e-6),
        halfH / Math.max(Math.abs(dy), 1e-6),
      );
    } else {
      scale = (halfW + 4) / Math.max(Math.hypot(dx, dy), 1e-6);
    }
    scale = Math.min(scale, 0.5);
    /* eslint-disable no-param-reassign */
    out[0] = model.x[node] + dx * scale;
    out[1] = model.y[node] + dy * scale;
    /* eslint-enable no-param-reassign */
  }

  private rebuildBuffers() {
    const { model, theme } = this;
    if (this.iconsStale) {
      this.sortLeaves();
    }
    const rectBytes = (this.groups.length + this.leaves.length) * RECT_STRIDE;
    if (this.rectData.byteLength < rectBytes) {
      this.rectData = new ArrayBuffer(Math.ceil(rectBytes / 64) * 80);
    }
    const rectFloats = new Float32Array(this.rectData);
    const rectByteView = new Uint8Array(this.rectData);
    rectFloats.fill(0, 0, rectBytes / 4);
    this.writeRects(this.groups, true, rectFloats, rectByteView, 0);
    this.writeRects(
      this.leaves,
      false,
      rectFloats,
      rectByteView,
      this.groups.length,
    );
    const edgeCount = model.edges.length;
    const edgeBytes = edgeCount * EDGE_STRIDE;
    if (this.edgeData.byteLength < edgeBytes) {
      this.edgeData = new ArrayBuffer(Math.ceil(edgeBytes / 64) * 80);
    }
    const floats = new Float32Array(this.edgeData);
    const bytes = new Uint8Array(this.edgeData);
    const color = parseColor(theme.edge);
    const from = [0, 0];
    const to = [0, 0];
    if (this.edgeBox.length < edgeCount * 4) {
      this.edgeBox = new Float32Array(edgeCount * 4);
    }
    const box = this.edgeBox;
    // Rows are written one after another, so an edge that is left out leaves no gap.
    let row = 0;
    for (let e = 0; e < edgeCount; e += 1) {
      const source = model.edgeSource[e];
      const target = model.edgeTarget[e];
      if (model.hidden[source] === 1 || model.hidden[target] === 1) {
        // eslint-disable-next-line no-continue -- an edge is hidden with either of its ends
        continue;
      }
      if (source === target) {
        // A loop out of the top edge and back into the right edge, round the top right corner.
        const reach = Math.min(
          Math.min(model.w[source], model.h[source]) * SELF_LOOP_SPAN,
          SELF_LOOP_MOST,
        );
        const right = model.x[source] + model.w[source] / 2;
        const top = model.y[source] - model.h[source] / 2;
        from[0] = right - reach;
        from[1] = top;
        to[0] = right;
        to[1] = top + reach;
      } else {
        this.anchor(source, model.x[target], model.y[target], from);
        this.anchor(target, model.x[source], model.y[source], to);
      }
      const at = row * (EDGE_STRIDE / 4);
      /* eslint-disable prefer-destructuring -- plain copies between arrays, in the hottest loop there is */
      floats[at] = from[0];
      floats[at + 1] = from[1];
      floats[at + 2] = to[0];
      floats[at + 3] = to[1];
      /* eslint-enable prefer-destructuring */
      floats[at + 4] = this.edgeCurve[e];
      floats[at + 5] = theme.edgeWidth;
      bytes.set(color, row * EDGE_STRIDE + 24);
      floats[at + 7] = this.edgeState[e];
      // The curve stays inside the triangle of its two ends and its control point.
      const bend = this.edgeCurve[e];
      const controlX = (from[0] + to[0]) / 2 - (to[1] - from[1]) * bend;
      const controlY = (from[1] + to[1]) / 2 + (to[0] - from[0]) * bend;
      box[row * 4] = Math.min(from[0], to[0], controlX);
      box[row * 4 + 1] = Math.min(from[1], to[1], controlY);
      box[row * 4 + 2] = Math.max(from[0], to[0], controlX);
      box[row * 4 + 3] = Math.max(from[1], to[1], controlY);
      row += 1;
    }
    this.edgeRows = row;
    this.bounds = graphBounds(model);
    this.buffersStale = false;
    this.visible.stale = true;
  }

  /**
   * Chooses what to draw. Only the boxes, nodes and edges in or near the view are sent to the GPU, so the cost of a
   * frame follows what is on screen, not the size of the graph.
   *
   * The choice is made for an area larger than the view and kept until the view leaves that area, or shrinks to a
   * small part of it. Most frames of a pan or zoom therefore reuse the last choice and send nothing.
   */
  private cull() {
    const { camera, visible, bounds } = this;
    const halfW = this.width / 2 / camera.zoom;
    const halfH = this.height / 2 / camera.zoom;
    const viewLeft = camera.x - halfW;
    const viewRight = camera.x + halfW;
    const viewTop = camera.y - halfH;
    const viewBottom = camera.y + halfH;
    if (!visible.stale) {
      const inside =
        visible.everything ||
        (viewLeft >= visible.left &&
          viewRight <= visible.right &&
          viewTop >= visible.top &&
          viewBottom <= visible.bottom);
      const chosenArea =
        (visible.right - visible.left) * (visible.bottom - visible.top);
      const snug = chosenArea <= halfW * halfH * 4 * CULL_SLACK;
      if (inside && snug) {
        return;
      }
    }

    // Take in half a view more on every side, so the view can move some way before choosing again.
    let left = viewLeft - halfW;
    let right = viewRight + halfW;
    let top = viewTop - halfH;
    let bottom = viewBottom + halfH;
    const everything =
      left <= bounds.x &&
      top <= bounds.y &&
      right >= bounds.x + bounds.width &&
      bottom >= bounds.y + bounds.height;
    if (everything) {
      // Record the graph's own extent, so that zooming far in is noticed as the view becoming a small part of it.
      left = bounds.x;
      top = bounds.y;
      right = bounds.x + bounds.width;
      bottom = bounds.y + bounds.height;
    }
    visible.left = left;
    visible.top = top;
    visible.right = right;
    visible.bottom = bottom;
    visible.everything = everything;
    visible.stale = false;

    const groupCount = this.groups.length;
    const leafCount = this.leaves.length;
    const edgeCount = this.edgeRows;
    const rectBytes = (groupCount + leafCount) * RECT_STRIDE;
    const edgeBytes = edgeCount * EDGE_STRIDE;
    if (everything) {
      // Nothing to leave out: send the buffers as they are.
      this.groupMesh.upload(
        new Uint8Array(this.rectData, 0, groupCount * RECT_STRIDE),
      );
      this.nodeMesh.upload(
        new Uint8Array(
          this.rectData,
          groupCount * RECT_STRIDE,
          leafCount * RECT_STRIDE,
        ),
      );
      this.edgeMesh.upload(new Uint8Array(this.edgeData, 0, edgeBytes));
      visible.groups = groupCount;
      visible.edges = edgeCount;
      visible.batches = this.batches;
      return;
    }

    if (this.visibleRects.byteLength < rectBytes) {
      this.visibleRects = new ArrayBuffer(this.rectData.byteLength);
    }
    if (this.visibleEdges.byteLength < edgeBytes) {
      this.visibleEdges = new ArrayBuffer(this.edgeData.byteLength);
    }
    // Rows are copied a word at a time. A row's first four numbers are its centre and half its size.
    const rectWords = RECT_STRIDE / 4;
    const floats = new Float32Array(this.rectData);
    const source = new Uint32Array(this.rectData);
    const target = new Uint32Array(this.visibleRects);
    let written = 0;
    const copyRects = (first: number, count: number) => {
      const start = written;
      for (let row = first; row < first + count; row += 1) {
        const at = row * rectWords;
        if (
          floats[at] + floats[at + 2] >= left &&
          floats[at] - floats[at + 2] <= right &&
          floats[at + 1] + floats[at + 3] >= top &&
          floats[at + 1] - floats[at + 3] <= bottom
        ) {
          const to = written * rectWords;
          for (let word = 0; word < rectWords; word += 1) {
            target[to + word] = source[at + word];
          }
          written += 1;
        }
      }
      return written - start;
    };
    visible.groups = copyRects(0, groupCount);
    visible.batches = [];
    this.batches.forEach((batch) => {
      const first = written - visible.groups;
      const count = copyRects(groupCount + batch.first, batch.count);
      if (count > 0) {
        visible.batches.push({ page: batch.page, first, count });
      }
    });
    this.groupMesh.upload(
      new Uint8Array(this.visibleRects, 0, visible.groups * RECT_STRIDE),
    );
    this.nodeMesh.upload(
      new Uint8Array(
        this.visibleRects,
        visible.groups * RECT_STRIDE,
        (written - visible.groups) * RECT_STRIDE,
      ),
    );

    const edgeWords = EDGE_STRIDE / 4;
    const box = this.edgeBox;
    const edgeSource = new Uint32Array(this.edgeData);
    const edgeTarget = new Uint32Array(this.visibleEdges);
    let kept = 0;
    for (let e = 0; e < edgeCount; e += 1) {
      if (
        box[e * 4 + 2] >= left &&
        box[e * 4] <= right &&
        box[e * 4 + 3] >= top &&
        box[e * 4 + 1] <= bottom
      ) {
        const from = e * edgeWords;
        const to = kept * edgeWords;
        for (let word = 0; word < edgeWords; word += 1) {
          edgeTarget[to + word] = edgeSource[from + word];
        }
        kept += 1;
      }
    }
    visible.edges = kept;
    this.edgeMesh.upload(
      new Uint8Array(this.visibleEdges, 0, kept * EDGE_STRIDE),
    );
  }

  // ---------------------------------------------------------------- drawing

  /**
   * Matches the canvas to the size of its container. Called by itself when the container changes size.
   */
  resize() {
    const box = this.container.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const width = Math.max(1, Math.round(box.width));
    const height = Math.max(1, Math.round(box.height));
    if (dpr !== this.dpr) {
      this.buffersStale = true;
    }
    const first = this.width === 1 && this.height === 1;
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.labels.resize(width, height, dpr);
    if (first && this.model.nodes.length > 0) {
      this.fit({ animate: false });
    }
    // Draw at once: a canvas is cleared when it is resized, and waiting a frame would show a flash.
    this.draw();
  }

  private requestFrame() {
    if (this.frame !== 0 || this.destroyed) {
      return;
    }
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.draw();
    });
  }

  private setView(program: Program) {
    const { camera } = this;
    program.use();
    program.set4f(
      "uView",
      camera.x,
      camera.y,
      (2 * camera.zoom) / this.width,
      (2 * camera.zoom) / this.height,
    );
    program.set1f("uPixel", camera.zoom * this.dpr);
  }

  private draw() {
    if (this.destroyed) {
      return;
    }
    const { gl, theme, camera, dpr } = this;
    if (this.buffersStale) {
      this.rebuildBuffers();
    }
    this.cull();
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    const background = parseColor(theme.background);
    gl.clearColor(
      background[0] / 255,
      background[1] / 255,
      background[2] / 255,
      1,
    );
    gl.clear(gl.COLOR_BUFFER_BIT);

    const grid = parseColor(theme.grid);
    if (grid[3] > 0) {
      this.gridProgram.use();
      this.gridProgram.set2f(
        "uResolution",
        this.canvas.width,
        this.canvas.height,
      );
      this.gridProgram.set2f("uCenter", camera.x, camera.y);
      this.gridProgram.set1f("uPixel", camera.zoom * dpr);
      this.gridProgram.set1f("uDotSize", 1.1 * dpr);
      this.gridProgram.set4f(
        "uColor",
        grid[0] / 255,
        grid[1] / 255,
        grid[2] / 255,
        grid[3] / 255,
      );
      gl.bindVertexArray(null);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    const accent = parseColor(theme.accent);
    const setAccent = (program: Program) => {
      program.set4f(
        "uAccent",
        accent[0] / 255,
        accent[1] / 255,
        accent[2] / 255,
        1,
      );
      program.set1f("uDim", theme.dimOpacity);
    };

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.blankTexture);
    this.setView(this.rectProgram);
    setAccent(this.rectProgram);
    this.rectProgram.set1i("uTexture", 0);
    this.rectProgram.set1f("uGlow", 10 * dpr);
    this.rectProgram.set1f("uSmallest", 0);
    this.groupMesh.draw(0, this.visible.groups);

    // Lines and arrowheads keep to a readable size on screen across most of the zoom range.
    const scale = Math.min(1.6, Math.max(0.45, camera.zoom)) * dpr;
    const arrow = 7.5 * Math.min(1.6, Math.max(0.3, camera.zoom)) * dpr;
    const edgeCount = this.visible.edges;
    this.setView(this.edgeProgram);
    setAccent(this.edgeProgram);
    this.edgeProgram.set1f("uWidthScale", scale);
    this.edgeProgram.set1f("uArrow", arrow);
    this.edgeMesh.draw(0, edgeCount);
    if (arrow >= 3 * dpr) {
      this.setView(this.arrowProgram);
      setAccent(this.arrowProgram);
      this.arrowProgram.set1f("uArrow", arrow);
      this.arrowMesh.draw(0, edgeCount);
    }

    this.rectProgram.use();
    this.rectProgram.set1f("uSmallest", 1.5 * dpr);
    this.visible.batches.forEach((batch) => {
      gl.bindTexture(
        gl.TEXTURE_2D,
        batch.page >= 0 ? this.atlas.texture(batch.page) : this.blankTexture,
      );
      this.nodeMesh.draw(batch.first, batch.count);
    });
    gl.bindVertexArray(null);

    this.labels.draw({
      model: this.model,
      theme,
      camera,
      layout: this.layoutOptions,
      groups: this.groups,
      grid: this.grid,
      nodeState: this.nodeState,
      focus: this.focusNode(),
    });
  }

  /**
   * Stops drawing, and removes everything the renderer added to the container.
   */
  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.frame);
    cancelAnimationFrame(this.animation);
    this.observer?.disconnect();
    this.atlas.destroy();
    [this.groupMesh, this.nodeMesh, this.arrowMesh, this.edgeMesh].forEach(
      (mesh) => mesh.destroy(),
    );
    [
      this.rectProgram,
      this.edgeProgram,
      this.arrowProgram,
      this.gridProgram,
    ].forEach((program) => program.destroy());
    this.gl.deleteTexture(this.blankTexture);
    this.labels.destroy();
    this.canvas.remove();
    this.listeners.select.clear();
    this.listeners.hover.clear();
  }
}
