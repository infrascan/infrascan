import type { GraphModel } from "./model";
import type { LayoutOptions } from "./types";

export const DEFAULT_LAYOUT: Required<LayoutOptions> = {
  aspectRatio: 1.6,
  cellWidth: 112,
  labelHeight: 24,
  nodeGap: 14,
  rankGap: 52,
  groupGap: 28,
  groupPadding: 18,
  groupHeader: 30,
};

const DEFAULT_NODE_SIZE = 48;

interface Scratch {
  options: Required<LayoutOptions>;
  model: GraphModel;
  /** Size of the space each node takes in its parent: a node with its label, or a whole box. */
  boxW: Float32Array;
  boxH: Float32Array;
  /** Top left corner of that space, measured from the top left of the parent's contents. */
  relX: Float32Array;
  relY: Float32Array;
  /** Position of each node in the list of children being laid out. */
  local: Int32Array;
}

interface Block {
  width: number;
  height: number;
  /** Local indices of the nodes in the block. */
  members: number[];
}

interface Size {
  width: number;
  height: number;
}

function gapBetween(scratch: Scratch, a: number, b: number): number {
  const { model, options } = scratch;
  return model.children[a].length > 0 || model.children[b].length > 0
    ? options.groupGap
    : options.nodeGap;
}

/**
 * Lays out nodes that are connected to each other as rows: a node sits in a row below every node that points at it,
 * and each row is ordered and shifted to keep nodes near the ones they connect to. A row too wide for the box wraps.
 *
 * Positions are written to `posX` and `posY` (top left corners, by local index), measured from the block's corner.
 */
function layoutLayered(
  scratch: Scratch,
  items: number[],
  members: number[],
  out: number[][],
  shape: number,
  sideways: boolean,
  posX: Float64Array,
  posY: Float64Array,
): Size {
  const { options } = scratch;
  // Everything below is written for rows stacked downwards. Sideways, widths and heights swap on the way in and
  // positions swap on the way out, which turns the rows into columns.
  const boxW = sideways ? scratch.boxH : scratch.boxW;
  const boxH = sideways ? scratch.boxW : scratch.boxH;
  const total = items.length;

  // Break cycles: an edge that points back at a node the walk is still inside is treated as pointing the other way.
  const inDegree = new Int32Array(total);
  members.forEach((a) => {
    out[a].forEach((b) => {
      inDegree[b] += 1;
    });
  });
  const state = new Uint8Array(total);
  const succ: number[][] = [];
  const pred: number[][] = [];
  members.forEach((a) => {
    succ[a] = [];
    pred[a] = [];
  });
  const starts = members
    .filter((a) => inDegree[a] === 0)
    .concat(members.filter((a) => inDegree[a] !== 0));
  const stack: number[] = [];
  const cursor = new Int32Array(total);
  starts.forEach((start) => {
    if (state[start] !== 0) {
      return;
    }
    stack.push(start);
    state[start] = 1;
    while (stack.length > 0) {
      const a = stack[stack.length - 1];
      if (cursor[a] < out[a].length) {
        const b = out[a][cursor[a]];
        cursor[a] += 1;
        if (state[b] === 1) {
          succ[b].push(a);
          pred[a].push(b);
        } else {
          succ[a].push(b);
          pred[b].push(a);
          if (state[b] === 0) {
            state[b] = 1;
            stack.push(b);
          }
        }
      } else {
        state[a] = 2;
        stack.pop();
      }
    }
  });

  // Rank each node one below the lowest node pointing at it.
  const rank = new Int32Array(total);
  const waiting = new Int32Array(total);
  const queue: number[] = [];
  members.forEach((a) => {
    waiting[a] = pred[a].length;
    if (waiting[a] === 0) {
      queue.push(a);
    }
  });
  for (let head = 0; head < queue.length; head += 1) {
    const a = queue[head];
    const below = succ[a];
    for (let i = 0; i < below.length; i += 1) {
      const b = below[i];
      if (rank[b] < rank[a] + 1) {
        rank[b] = rank[a] + 1;
      }
      waiting[b] -= 1;
      if (waiting[b] === 0) {
        queue.push(b);
      }
    }
  }
  // A node nothing points at sits directly above the first node it points at, not at the very top.
  let rankCount = 0;
  members.forEach((a) => {
    if (pred[a].length === 0 && succ[a].length > 0) {
      let nearest = Infinity;
      succ[a].forEach((b) => {
        nearest = Math.min(nearest, rank[b]);
      });
      rank[a] = nearest - 1;
    }
    rankCount = Math.max(rankCount, rank[a] + 1);
  });

  const ranks: number[][] = [];
  for (let r = 0; r < rankCount; r += 1) {
    ranks.push([]);
  }
  members.forEach((a) => ranks[rank[a]].push(a));

  // Order each rank by where its neighbours sit, sweeping down then up.
  const order = new Float64Array(total);
  const place = (row: number[]) => {
    row.forEach((a, i) => {
      order[a] = (i + 0.5) / row.length;
    });
  };
  ranks.forEach(place);
  const sortRank = (row: number[], neighbours: number[][], above: boolean) => {
    const key = new Map<number, number>();
    row.forEach((a) => {
      let sum = 0;
      let seen = 0;
      const near = neighbours[a];
      for (let i = 0; i < near.length; i += 1) {
        if (above ? rank[near[i]] < rank[a] : rank[near[i]] > rank[a]) {
          sum += order[near[i]];
          seen += 1;
        }
      }
      key.set(a, seen > 0 ? sum / seen : order[a]);
    });
    row.sort((a, b) => (key.get(a) as number) - (key.get(b) as number));
    place(row);
  };
  for (let sweep = 0; sweep < 3; sweep += 1) {
    for (let r = 1; r < rankCount; r += 1) {
      sortRank(ranks[r], pred, true);
    }
    for (let r = rankCount - 2; r >= 0; r -= 1) {
      sortRank(ranks[r], succ, false);
    }
  }

  // Choose how wide rows may be. Narrower rows wrap more ranks and make the block taller, so search for the width
  // at which the block comes out the wanted shape.
  const rankWidth: number[] = [];
  const rankHeight: number[] = [];
  let maxWidth = 0;
  let narrowest = 0;
  ranks.forEach((row) => {
    let width = 0;
    let height = 0;
    row.forEach((a, i) => {
      width += boxW[items[a]];
      if (i > 0) {
        width += gapBetween(scratch, items[row[i - 1]], items[a]);
      }
      height = Math.max(height, boxH[items[a]]);
      narrowest = Math.max(narrowest, boxW[items[a]]);
    });
    rankWidth.push(width);
    rankHeight.push(height);
    maxWidth = Math.max(maxWidth, width);
  });
  const heightAt = (limit: number) => {
    let height = 0;
    for (let r = 0; r < rankCount; r += 1) {
      const wraps = Math.max(1, Math.ceil(rankWidth[r] / limit));
      height +=
        wraps * rankHeight[r] +
        (wraps - 1) * options.nodeGap +
        (r > 0 ? options.rankGap : 0);
    }
    return height;
  };
  if (maxWidth / heightAt(maxWidth) > shape) {
    let low = narrowest;
    for (let step = 0; step < 24 && maxWidth - low > 1; step += 1) {
      const middle = (low + maxWidth) / 2;
      if (middle / heightAt(middle) >= shape) {
        maxWidth = middle;
      } else {
        low = middle;
      }
    }
  }

  // Split ranks into rows no wider than that, and stack the rows.
  const rows: number[][] = [];
  const rowY: number[] = [];
  let y = 0;
  ranks.forEach((row, r) => {
    if (row.length === 0) {
      return;
    }
    if (r > 0) {
      y += options.rankGap;
    }
    let current: number[] = [];
    let width = 0;
    let height = 0;
    const flush = () => {
      rows.push(current);
      rowY.push(y);
      y += height;
      current = [];
      width = 0;
      height = 0;
    };
    row.forEach((a) => {
      const item = items[a];
      const gap =
        current.length > 0
          ? gapBetween(scratch, items[current[current.length - 1]], item)
          : 0;
      if (current.length > 0 && width + gap + boxW[item] > maxWidth) {
        flush();
        y += options.nodeGap;
        width = boxW[item];
      } else {
        width += gap + boxW[item];
      }
      current.push(a);
      height = Math.max(height, boxH[item]);
    });
    flush();
  });

  // Centre each row, then pull nodes towards the nodes they connect to in the rows already placed.
  const centre = new Float64Array(total);
  const rowOf = new Int32Array(total);
  rows.forEach((row, r) => {
    let width = 0;
    row.forEach((a, i) => {
      rowOf[a] = r;
      width += boxW[items[a]];
      if (i > 0) {
        width += gapBetween(scratch, items[row[i - 1]], items[a]);
      }
    });
    let x = -width / 2;
    row.forEach((a, i) => {
      if (i > 0) {
        x += gapBetween(scratch, items[row[i - 1]], items[a]);
      }
      centre[a] = x + boxW[items[a]] / 2;
      x += boxW[items[a]];
    });
  });
  const pull = (row: number[], r: number, above: boolean) => {
    const wanted: number[] = [];
    let pulled = false;
    row.forEach((a) => {
      let sum = 0;
      let seen = 0;
      [pred[a], succ[a]].forEach((near) => {
        for (let i = 0; i < near.length; i += 1) {
          if (above ? rowOf[near[i]] < r : rowOf[near[i]] > r) {
            sum += centre[near[i]];
            seen += 1;
          }
        }
      });
      pulled = pulled || seen > 0;
      wanted.push(seen > 0 ? sum / seen : centre[a]);
    });
    if (!pulled) {
      return;
    }
    let edge = -Infinity;
    let drift = 0;
    row.forEach((a, i) => {
      const half = boxW[items[a]] / 2;
      const gap = i > 0 ? gapBetween(scratch, items[row[i - 1]], items[a]) : 0;
      centre[a] = Math.max(wanted[i], edge + gap + half);
      edge = centre[a] + half;
      drift += wanted[i] - centre[a];
    });
    drift /= row.length;
    row.forEach((a) => {
      centre[a] += drift;
    });
  };
  for (let r = 1; r < rows.length; r += 1) {
    pull(rows[r], r, true);
  }
  for (let r = rows.length - 2; r >= 0; r -= 1) {
    pull(rows[r], r, false);
  }
  for (let r = 1; r < rows.length; r += 1) {
    pull(rows[r], r, true);
  }

  let left = Infinity;
  let right = -Infinity;
  members.forEach((a) => {
    left = Math.min(left, centre[a] - boxW[items[a]] / 2);
    right = Math.max(right, centre[a] + boxW[items[a]] / 2);
  });
  /* eslint-disable no-param-reassign */
  rows.forEach((row, r) => {
    row.forEach((a) => {
      const along = centre[a] - boxW[items[a]] / 2 - left;
      posX[a] = sideways ? rowY[r] : along;
      posY[a] = sideways ? along : rowY[r];
    });
  });
  /* eslint-enable no-param-reassign */
  return sideways
    ? { width: y, height: right - left }
    : { width: right - left, height: y };
}

/**
 * Lays out the children of one box, or the nodes with no parent. `pairs` are the connections between those children:
 * an edge between two nodes deeper down counts as a connection between the children that hold them.
 */
function layoutContainer(
  scratch: Scratch,
  items: number[],
  pairs: number[] | undefined,
): Size {
  const { model, boxW, boxH, relX, relY, local, options } = scratch;
  const total = items.length;
  if (total === 0) {
    return { width: 0, height: 0 };
  }
  let area = 0;
  let widest = 0;
  for (let i = 0; i < total; i += 1) {
    local[items[i]] = i;
    area +=
      (boxW[items[i]] + options.nodeGap) * (boxH[items[i]] + options.nodeGap);
    widest = Math.max(widest, boxW[items[i]]);
  }
  const maxWidth = Math.max(
    widest,
    Math.sqrt(area * options.aspectRatio) * 1.15,
  );

  // Connections between the children, without repeats, and the sets of children they join together.
  const out: number[][] = new Array(total);
  for (let i = 0; i < total; i += 1) {
    out[i] = [];
  }
  const joined = new Int32Array(total);
  for (let i = 0; i < total; i += 1) {
    joined[i] = i;
  }
  const find = (start: number): number => {
    let root = start;
    while (joined[root] !== root) {
      root = joined[root];
    }
    let current = start;
    while (joined[current] !== root) {
      const next = joined[current];
      joined[current] = root;
      current = next;
    }
    return root;
  };
  if (pairs != null) {
    const known = new Set<number>();
    for (let p = 0; p < pairs.length; p += 2) {
      const a = local[pairs[p]];
      const b = local[pairs[p + 1]];
      const key = a * total + b;
      if (!known.has(key)) {
        known.add(key);
        out[a].push(b);
        joined[find(a)] = find(b);
      }
    }
  }

  const posX = new Float64Array(total);
  const posY = new Float64Array(total);
  const blocks: Block[] = [];
  const components = new Map<number, number[]>();
  const loose: number[] = [];
  for (let i = 0; i < total; i += 1) {
    const root = find(i);
    const component = components.get(root);
    if (component != null) {
      component.push(i);
    } else {
      components.set(root, [i]);
    }
  }
  const sideX = new Float64Array(total);
  const sideY = new Float64Array(total);
  // How much room a block takes, counting a block of the wrong shape as larger than it is.
  const cost = (size: Size) =>
    size.width *
    size.height *
    (1 + Math.abs(Math.log(size.width / size.height / options.aspectRatio)));
  components.forEach((members) => {
    if (members.length > 1) {
      // Try rows flowing down and columns flowing across, and keep whichever packs better.
      const down = layoutLayered(
        scratch,
        items,
        members,
        out,
        options.aspectRatio,
        false,
        posX,
        posY,
      );
      const across = layoutLayered(
        scratch,
        items,
        members,
        out,
        1 / options.aspectRatio,
        true,
        sideX,
        sideY,
      );
      if (cost(across) < cost(down)) {
        members.forEach((i) => {
          posX[i] = sideX[i];
          posY[i] = sideY[i];
        });
        blocks.push({ ...across, members });
      } else {
        blocks.push({ ...down, members });
      }
    } else if (model.children[items[members[0]]].length > 0) {
      const item = items[members[0]];
      blocks.push({ width: boxW[item], height: boxH[item], members });
    } else {
      loose.push(members[0]);
    }
  });

  // Nodes connected to nothing here fill a grid, with nodes of a type side by side.
  if (loose.length > 0) {
    const text = (i: number) => {
      const node = model.nodes[items[i]];
      return `${node.type ?? ""}\u0000${node.label ?? node.id}`;
    };
    const keys = new Map<number, string>();
    loose.forEach((i) => keys.set(i, text(i)));
    loose.sort((a, b) => {
      const ka = keys.get(a) as string;
      const kb = keys.get(b) as string;
      if (ka === kb) {
        return 0;
      }
      return ka < kb ? -1 : 1;
    });
    let cellW = 0;
    let cellH = 0;
    loose.forEach((i) => {
      cellW = Math.max(cellW, boxW[items[i]]);
      cellH = Math.max(cellH, boxH[items[i]]);
    });
    const stepX = cellW + options.nodeGap;
    const stepY = cellH + options.nodeGap;
    const fit = Math.max(1, Math.floor((maxWidth + options.nodeGap) / stepX));
    const square = Math.ceil(
      Math.sqrt((loose.length * stepY * options.aspectRatio) / stepX),
    );
    const columns = Math.max(1, Math.min(loose.length, fit, square));
    loose.forEach((i, position) => {
      posX[i] = (position % columns) * stepX + (cellW - boxW[items[i]]) / 2;
      posY[i] = Math.floor(position / columns) * stepY;
    });
    const rowsUsed = Math.ceil(loose.length / columns);
    blocks.push({
      width: columns * stepX - options.nodeGap,
      height: rowsUsed * stepY - options.nodeGap,
      members: loose,
    });
  }

  // Pack the blocks into rows, tallest first so each row wastes little height. How wide the rows may be decides the
  // shape of the box, so several widths are tried and the one that packs best is kept.
  blocks.sort((a, b) => b.height - a.height || b.width - a.width);
  let widestBlock = 0;
  let allInARow = -options.groupGap;
  blocks.forEach((block) => {
    widestBlock = Math.max(widestBlock, block.width);
    allInARow += block.width + options.groupGap;
  });
  const blockX = new Float64Array(blocks.length);
  const blockY = new Float64Array(blocks.length);
  const pack = (rowWidth: number): Size => {
    let x = 0;
    let y = 0;
    let rowHeight = 0;
    let width = 0;
    blocks.forEach((block, position) => {
      if (x > 0 && x + block.width > rowWidth) {
        x = 0;
        y += rowHeight + options.groupGap;
        rowHeight = 0;
      }
      blockX[position] = x;
      blockY[position] = y;
      width = Math.max(width, x + block.width);
      x += block.width + options.groupGap;
      rowHeight = Math.max(rowHeight, block.height);
    });
    return { width, height: y + rowHeight };
  };
  let best = widestBlock;
  let bestCost = Infinity;
  for (let rowWidth = widestBlock; ; rowWidth *= 1.2) {
    const candidate = Math.min(rowWidth, allInARow);
    const candidateCost = cost(pack(candidate));
    if (candidateCost < bestCost) {
      best = candidate;
      bestCost = candidateCost;
    }
    if (candidate >= allInARow) {
      break;
    }
  }
  const size = pack(best);
  blocks.forEach((block, position) => {
    block.members.forEach((i) => {
      relX[items[i]] = blockX[position] + posX[i];
      relY[items[i]] = blockY[position] + posY[i];
    });
  });
  return size;
}

/**
 * Finds, for each edge, the box its two ends first share, and records it as a connection between the two children of
 * that box which hold the ends. An edge between a box and something inside it connects nothing at any level.
 */
function liftEdges(model: GraphModel): Map<number, number[]> {
  const { parent, depth, edgeSource, edgeTarget } = model;
  const lifted = new Map<number, number[]>();
  for (let e = 0; e < edgeSource.length; e += 1) {
    let a = edgeSource[e];
    let b = edgeTarget[e];
    if (model.hidden[a] === 1 || model.hidden[b] === 1) {
      // Matching ends: an edge to a hidden node connects nothing.
      b = a;
    }
    while (depth[a] > depth[b]) {
      a = parent[a];
    }
    while (depth[b] > depth[a]) {
      b = parent[b];
    }
    if (a !== b) {
      while (parent[a] !== parent[b]) {
        a = parent[a];
        b = parent[b];
      }
      const pairs = lifted.get(parent[a]);
      if (pairs != null) {
        pairs.push(a, b);
      } else {
        lifted.set(parent[a], [a, b]);
      }
    }
  }
  return lifted;
}

/**
 * Minimum width of a box, so that a short title is not cut off by a box holding a single node.
 */
function titleWidth(label: string | undefined, padding: number): number {
  return Math.min(220, (label?.length ?? 0) * 7 + padding * 2);
}

/* eslint-disable no-param-reassign -- the functions below exist to write positions into the model */

/**
 * Positions every node of the model, writing `x`, `y`, `w` and `h`.
 *
 * The layout works from the innermost boxes outwards. In each box, children that are connected are arranged in rows
 * that follow the direction of their edges, children connected to nothing fill a grid, and the pieces are packed
 * together. The box is then sized to fit, and is itself placed the same way in its parent. It is a single pass with no
 * simulation, so it is quick on large graphs and gives the same result every time.
 *
 * A node's size is read from `w`: set it before the call to give a node a size other than the default.
 */
export function layoutGraph(model: GraphModel, layout?: LayoutOptions): void {
  const options = { ...DEFAULT_LAYOUT, ...layout };
  const count = model.nodes.length;
  const scratch: Scratch = {
    options,
    model,
    boxW: new Float32Array(count),
    boxH: new Float32Array(count),
    relX: new Float32Array(count),
    relY: new Float32Array(count),
    local: new Int32Array(count),
  };
  const { boxW, boxH, relX, relY } = scratch;
  const lifted = liftEdges(model);
  const inset = new Float32Array(count);

  const order = Array.from({ length: count }, (_, i) => i).sort(
    (a, b) => model.depth[b] - model.depth[a],
  );
  // Hidden nodes take no room: they are left out of their parents' children, and keep whatever position they had.
  const { hidden } = model;
  const anyHidden = hidden.includes(1);
  const shown = (nodes: number[]) =>
    anyHidden ? nodes.filter((node) => hidden[node] === 0) : nodes;
  order.forEach((node) => {
    if (hidden[node] === 1) {
      return;
    }
    const children = model.children[node];
    if (children.length === 0) {
      const size = model.w[node] > 0 ? model.w[node] : DEFAULT_NODE_SIZE;
      boxW[node] = Math.max(size, options.cellWidth);
      boxH[node] = size + options.labelHeight;
      return;
    }
    const content = layoutContainer(scratch, shown(children), lifted.get(node));
    const width = Math.max(
      content.width + options.groupPadding * 2,
      titleWidth(model.nodes[node].label, options.groupPadding),
    );
    inset[node] = (width - content.width) / 2;
    boxW[node] = width;
    boxH[node] =
      content.height + options.groupPadding * 2 + options.groupHeader;
  });
  layoutContainer(scratch, shown(model.roots), lifted.get(-1));

  // Turn positions inside parents into positions on the page, from the outside in.
  const left = new Float32Array(count);
  const top = new Float32Array(count);
  for (let i = order.length - 1; i >= 0; i -= 1) {
    const node = order[i];
    const parent = model.parent[node];
    if (hidden[node] === 1) {
      // eslint-disable-next-line no-continue -- nothing below applies to a node that was not laid out
      continue;
    }
    if (parent === -1) {
      left[node] = relX[node];
      top[node] = relY[node];
    } else {
      left[node] = left[parent] + inset[parent] + relX[node];
      top[node] =
        top[parent] + options.groupHeader + options.groupPadding + relY[node];
    }
    if (model.children[node].length > 0) {
      model.w[node] = boxW[node];
      model.h[node] = boxH[node];
      model.x[node] = left[node] + boxW[node] / 2;
      model.y[node] = top[node] + boxH[node] / 2;
    } else {
      const size = model.w[node] > 0 ? model.w[node] : DEFAULT_NODE_SIZE;
      model.w[node] = size;
      model.h[node] = size;
      model.x[node] = left[node] + boxW[node] / 2;
      model.y[node] = top[node] + size / 2;
    }
  }
}

/**
 * Resizes the boxes around `node` to fit their contents again after it has moved.
 */
export function refitAncestors(
  model: GraphModel,
  node: number,
  layout?: LayoutOptions,
): void {
  const options = { ...DEFAULT_LAYOUT, ...layout };
  let current = model.parent[node];
  while (current !== -1) {
    let left = Infinity;
    let right = -Infinity;
    let top = Infinity;
    let bottom = -Infinity;
    const children = model.children[current].filter(
      (child) => model.hidden[child] === 0,
    );
    if (children.length === 0) {
      // Nothing shown inside it to fit around.
      return;
    }
    for (let c = 0; c < children.length; c += 1) {
      const child = children[c];
      const leaf = model.children[child].length === 0;
      const halfW = leaf
        ? Math.max(model.w[child], options.cellWidth) / 2
        : model.w[child] / 2;
      left = Math.min(left, model.x[child] - halfW);
      right = Math.max(right, model.x[child] + halfW);
      top = Math.min(top, model.y[child] - model.h[child] / 2);
      bottom = Math.max(
        bottom,
        model.y[child] + model.h[child] / 2 + (leaf ? options.labelHeight : 0),
      );
    }
    left -= options.groupPadding;
    right += options.groupPadding;
    top -= options.groupPadding + options.groupHeader;
    bottom += options.groupPadding;
    model.x[current] = (left + right) / 2;
    model.y[current] = (top + bottom) / 2;
    model.w[current] = right - left;
    model.h[current] = bottom - top;
    current = model.parent[current];
  }
}

/* eslint-enable no-param-reassign */

/**
 * The rectangle that holds everything shown of the graph.
 */
export function graphBounds(model: GraphModel): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (let i = 0; i < model.nodes.length; i += 1) {
    if (model.hidden[i] === 0) {
      left = Math.min(left, model.x[i] - model.w[i] / 2);
      right = Math.max(right, model.x[i] + model.w[i] / 2);
      top = Math.min(top, model.y[i] - model.h[i] / 2);
      bottom = Math.max(bottom, model.y[i] + model.h[i] / 2);
    }
  }
  if (left > right) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}
