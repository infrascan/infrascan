import type { GraphModel } from "./model";

/**
 * A grid over the graph that answers "which nodes are near here" without looking at every node. It holds only the
 * nodes that are not boxes: boxes are few and large, and are simply checked in turn.
 */
export class SpatialGrid {
  private cell: number;

  private left = 0;

  private top = 0;

  private columns = 1;

  private rows = 1;

  private start = new Int32Array(2);

  private items = new Int32Array(0);

  constructor(cell = 160) {
    this.cell = cell;
  }

  build(model: GraphModel, leaves: ArrayLike<number>) {
    let left = Infinity;
    let right = -Infinity;
    let top = Infinity;
    let bottom = -Infinity;
    for (let i = 0; i < leaves.length; i += 1) {
      const node = leaves[i];
      left = Math.min(left, model.x[node]);
      right = Math.max(right, model.x[node]);
      top = Math.min(top, model.y[node]);
      bottom = Math.max(bottom, model.y[node]);
    }
    if (leaves.length === 0) {
      left = 0;
      right = 0;
      top = 0;
      bottom = 0;
    }
    // Very spread out graphs get larger cells rather than an enormous, mostly empty grid.
    let { cell } = this;
    while (((right - left) / cell + 1) * ((bottom - top) / cell + 1) > 4e6) {
      cell *= 2;
    }
    this.cell = cell;
    this.left = left;
    this.top = top;
    this.columns = Math.floor((right - left) / cell) + 1;
    this.rows = Math.floor((bottom - top) / cell) + 1;

    const start = new Int32Array(this.columns * this.rows + 1);
    const cells = new Int32Array(leaves.length);
    for (let i = 0; i < leaves.length; i += 1) {
      const node = leaves[i];
      const column = Math.floor((model.x[node] - left) / cell);
      const row = Math.floor((model.y[node] - top) / cell);
      cells[i] = row * this.columns + column;
      start[cells[i] + 1] += 1;
    }
    for (let c = 0; c < start.length - 1; c += 1) {
      start[c + 1] += start[c];
    }
    const items = new Int32Array(leaves.length);
    const cursor = start.slice(0, start.length - 1);
    for (let i = 0; i < leaves.length; i += 1) {
      items[cursor[cells[i]]] = leaves[i];
      cursor[cells[i]] += 1;
    }
    this.start = start;
    this.items = items;
  }

  /**
   * Calls `visit` with each node in the cells the rectangle touches, widened by `margin` on every side. Nodes
   * outside the rectangle but in those cells are included. Stops early if `visit` returns `false`.
   */
  query(
    left: number,
    top: number,
    right: number,
    bottom: number,
    margin: number,
    visit: (node: number) => boolean | void,
  ) {
    const { cell, columns, rows } = this;
    const firstColumn = Math.max(
      0,
      Math.floor((left - margin - this.left) / cell),
    );
    const lastColumn = Math.min(
      columns - 1,
      Math.floor((right + margin - this.left) / cell),
    );
    const firstRow = Math.max(0, Math.floor((top - margin - this.top) / cell));
    const lastRow = Math.min(
      rows - 1,
      Math.floor((bottom + margin - this.top) / cell),
    );
    for (let row = firstRow; row <= lastRow; row += 1) {
      for (let column = firstColumn; column <= lastColumn; column += 1) {
        const index = row * columns + column;
        for (let i = this.start[index]; i < this.start[index + 1]; i += 1) {
          if (visit(this.items[i]) === false) {
            return;
          }
        }
      }
    }
  }
}
