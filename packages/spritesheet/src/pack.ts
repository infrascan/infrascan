export interface Size {
  w: number;
  h: number;
}

export interface Frame extends Size {
  x: number;
  y: number;
}

export interface Packing {
  width: number;
  height: number;
  /** Where each size was placed, in the order the sizes were given. */
  frames: Frame[];
}

/**
 * Arranges rectangles in rows without overlap, tallest first so that each row wastes little height. `padding` is
 * kept clear around every rectangle and along the edges of the sheet.
 *
 * Without `maxWidth`, the sheet comes out roughly square.
 */
export function packFrames(
  sizes: Size[],
  padding = 0,
  maxWidth?: number,
): Packing {
  let area = 0;
  let widest = 0;
  sizes.forEach((size) => {
    area += (size.w + padding) * (size.h + padding);
    widest = Math.max(widest, size.w);
  });
  const limit = Math.max(
    widest + padding * 2,
    maxWidth ?? Math.ceil(Math.sqrt(area)) + padding,
  );

  const order = sizes
    .map((_, index) => index)
    .sort(
      (a, b) => sizes[b].h - sizes[a].h || sizes[b].w - sizes[a].w || a - b,
    );
  const frames: Frame[] = new Array(sizes.length);
  let x = padding;
  let y = padding;
  let rowHeight = 0;
  let width = 0;
  order.forEach((index) => {
    const size = sizes[index];
    if (x > padding && x + size.w + padding > limit) {
      x = padding;
      y += rowHeight + padding;
      rowHeight = 0;
    }
    frames[index] = { x, y, w: size.w, h: size.h };
    x += size.w + padding;
    width = Math.max(width, x);
    rowHeight = Math.max(rowHeight, size.h);
  });
  return {
    width: sizes.length > 0 ? width : 0,
    height: sizes.length > 0 ? y + rowHeight + padding : 0,
    frames,
  };
}
