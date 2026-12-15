import type { GraphModel } from "./model";
import type { SpatialGrid } from "./spatial";
import type { LayoutOptions, Theme } from "./types";

export interface LabelFrame {
  model: GraphModel;
  theme: Theme;
  camera: { x: number; y: number; zoom: number };
  layout: Required<LayoutOptions>;
  /** Boxes, outermost first. */
  groups: number[];
  grid: SpatialGrid;
  nodeState: Uint8Array;
  /** The hovered or selected node, or -1. */
  focus: number;
}

/** Below this size on screen, node labels are left out: they could not be read, and there would be thousands. */
const SMALLEST_LABEL = 6.5;
const MOST_LABELS = 2500;
/** With more labels than this in view, the outline behind each is skipped to keep drawing quick. */
const MOST_HALOS = 700;
const MOST_TITLES = 400;

/**
 * Text is drawn on a 2D canvas laid over the WebGL one. Only labels that are in view and large enough to read are
 * drawn, so the cost follows what is on screen, not the size of the graph.
 */
export class LabelLayer {
  private canvas: HTMLCanvasElement;

  private context: CanvasRenderingContext2D;

  private width = 1;

  private height = 1;

  private dpr = 1;

  /** Node labels cut to fit under the node, measured at the theme's label size. */
  private short = new Map<number, string>();

  private titles = new Map<number, { key: number; text: string }>();

  constructor(container: HTMLElement) {
    this.canvas = document.createElement("canvas");
    this.canvas.style.cssText =
      "position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none";
    container.appendChild(this.canvas);
    this.context = this.canvas.getContext("2d") as CanvasRenderingContext2D;
  }

  resize(width: number, height: number, dpr: number) {
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
  }

  /**
   * Forgets measured text. Called when labels, fonts or the layout change.
   */
  reset() {
    this.short.clear();
    this.titles.clear();
  }

  /**
   * The longest start of `text` that fits in `width` with the current font, ending in an ellipsis if cut.
   */
  private fit(text: string, width: number): string {
    const { context } = this;
    if (context.measureText(text).width <= width) {
      return text;
    }
    let low = 0;
    let high = text.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (context.measureText(`${text.slice(0, middle)}…`).width <= width) {
        low = middle;
      } else {
        high = middle - 1;
      }
    }
    return low > 0 ? `${text.slice(0, low).trimEnd()}…` : "";
  }

  draw(frame: LabelFrame) {
    const { context, width, height } = this;
    const { model, theme, camera, layout } = frame;
    const { zoom } = camera;
    context.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    context.clearRect(0, 0, width, height);
    const screenX = (x: number) => (x - camera.x) * zoom + width / 2;
    const screenY = (y: number) => (y - camera.y) * zoom + height / 2;

    this.drawTitles(frame, screenX, screenY);

    const size = theme.labelSize * Math.min(zoom, 1.2);
    if (size >= SMALLEST_LABEL) {
      const visible: number[] = [];
      frame.grid.query(
        camera.x - width / 2 / zoom,
        camera.y - height / 2 / zoom,
        camera.x + width / 2 / zoom,
        camera.y + height / 2 / zoom,
        layout.cellWidth,
        (node) => {
          visible.push(node);
          return visible.length < MOST_LABELS;
        },
      );
      // Labels are cut to length once, at the size they have at a zoom of 1. They scale with the view below that,
      // so a label cut to fit at one zoom fits at all of them.
      context.font = `500 ${theme.labelSize}px ${theme.font}`;
      for (let i = 0; i < visible.length; i += 1) {
        const node = visible[i];
        if (!this.short.has(node)) {
          const label = model.nodes[node].label ?? model.nodes[node].id;
          this.short.set(node, this.fit(label, layout.cellWidth - 6));
        }
      }
      context.font = `500 ${size}px ${theme.font}`;
      context.textAlign = "center";
      context.textBaseline = "top";
      context.lineJoin = "round";
      context.lineWidth = 3;
      context.strokeStyle = theme.labelHalo;
      context.fillStyle = theme.label;
      const halo = visible.length <= MOST_HALOS;
      const gap = 5 * Math.min(zoom, 1.2);
      for (let i = 0; i < visible.length; i += 1) {
        const node = visible[i];
        const text = this.short.get(node) as string;
        const x = screenX(model.x[node]);
        const y = screenY(model.y[node] + model.h[node] / 2) + gap;
        if (text !== "" && y < height && y > -size) {
          context.globalAlpha = frame.nodeState[node] === 1 ? 0.3 : 1;
          if (halo) {
            context.strokeText(text, x, y);
          }
          context.fillText(text, x, y);
        }
      }
      context.globalAlpha = 1;
    }

    if (frame.focus !== -1 && model.children[frame.focus].length === 0) {
      this.drawFocus(frame, screenX, screenY, size);
    }
  }

  /**
   * Titles of boxes. A title stays in view while any of its box's top edge is, and gives way to the title of a box
   * around it when the two would overlap.
   */
  private drawTitles(
    frame: LabelFrame,
    screenX: (x: number) => number,
    screenY: (y: number) => number,
  ) {
    const { context, width, height } = this;
    const { model, theme, camera, layout } = frame;
    const { zoom } = camera;
    const size = Math.min(13, Math.max(10, 12 * zoom));
    context.font = `600 ${size}px ${theme.font}`;
    context.textAlign = "left";
    context.textBaseline = "middle";
    context.lineJoin = "round";
    context.lineWidth = 3;
    context.strokeStyle = theme.labelHalo;
    const placed: number[] = [];
    for (
      let i = 0;
      i < frame.groups.length && placed.length < MOST_TITLES * 4;
      i += 1
    ) {
      const node = frame.groups[i];
      const boxWidth = model.w[node] * zoom;
      const boxHeight = model.h[node] * zoom;
      const left = screenX(model.x[node] - model.w[node] / 2);
      const top = screenY(model.y[node] - model.h[node] / 2);
      const onScreen =
        left < width &&
        left + boxWidth > 0 &&
        top < height &&
        top + boxHeight > 0;
      if (onScreen && boxWidth >= 56 && boxHeight >= 22) {
        const padding = Math.min(12, Math.max(6, layout.groupPadding * zoom));
        const x = Math.max(left, 0) + padding;
        const room = left + boxWidth - padding - x;
        const y =
          top +
          Math.max((layout.groupHeader * zoom) / 2 + 3 * zoom, size / 2 + 4);
        if (room >= 24 && y > 0 && y < height) {
          const key = Math.round(room / 6) * 100 + Math.round(size * 4);
          let title = this.titles.get(node);
          if (title == null || title.key !== key) {
            const label = model.nodes[node].label ?? model.nodes[node].id;
            title = { key, text: this.fit(label, room) };
            this.titles.set(node, title);
          }
          if (title.text !== "") {
            const textWidth = Math.min(room, title.text.length * size * 0.62);
            let clear = true;
            for (let p = 0; p < placed.length && clear; p += 4) {
              clear =
                x > placed[p + 2] ||
                x + textWidth < placed[p] ||
                y - size / 2 - 2 > placed[p + 3] ||
                y + size / 2 + 2 < placed[p + 1];
            }
            if (clear) {
              placed.push(x, y - size / 2, x + textWidth, y + size / 2);
              context.fillStyle =
                node === frame.focus ? theme.accent : theme.groupLabel;
              context.strokeText(title.text, x, y);
              context.fillText(title.text, x, y);
            }
          }
        }
      }
    }
  }

  /**
   * The full name of the node in focus, on a plate, so it can be read when labels are cut short or hidden.
   */
  private drawFocus(
    frame: LabelFrame,
    screenX: (x: number) => number,
    screenY: (y: number) => number,
    labelSize: number,
  ) {
    const { context } = this;
    const { model, theme, camera } = frame;
    const node = frame.focus;
    const label = model.nodes[node].label ?? model.nodes[node].id;
    if (labelSize >= SMALLEST_LABEL && this.short.get(node) === label) {
      return;
    }
    context.font = `600 12px ${theme.font}`;
    const text = this.fit(label, 420);
    const textWidth = context.measureText(text).width;
    const plateWidth = textWidth + 16;
    const plateHeight = 24;
    const x = Math.min(
      this.width - plateWidth / 2 - 6,
      Math.max(plateWidth / 2 + 6, screenX(model.x[node])),
    );
    const y =
      screenY(model.y[node] + model.h[node] / 2) +
      6 * Math.min(camera.zoom, 1.2);
    context.beginPath();
    context.roundRect(x - plateWidth / 2, y, plateWidth, plateHeight, 6);
    context.fillStyle = theme.nodeFill;
    context.fill();
    context.lineWidth = 1;
    context.strokeStyle = theme.accent;
    context.stroke();
    context.fillStyle = theme.groupLabel;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(text, x, y + plateHeight / 2 + 0.5);
  }

  destroy() {
    this.canvas.remove();
  }
}
