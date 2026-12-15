/**
 * The nodes connected to nothing: every node with no edges and no children,
 * then every parent that is left with neither once those are gone, up to the
 * root. The hide-isolated translation removes exactly these, and
 * get_available_categories counts them, so both agree on what is isolated.
 *
 * Generic over the node type, as a translation walks a core Graph and the
 * query tools a ScanState. Children are counted once, then counted down,
 * rather than listed again for every node taken: listing a region's
 * children for each node in it would cost the region's size every time.
 *
 * @returns the isolated nodes, each child before its parent.
 */
export function isolatedNodes<T>(
  nodes: Iterable<T>,
  parentOf: (node: T) => T | undefined,
  hasEdges: (node: T) => boolean,
): T[] {
  const all = [...nodes];
  const children = new Map<T, number>();
  for (const node of all) {
    const parent = parentOf(node);
    if (parent != null) children.set(parent, (children.get(parent) ?? 0) + 1);
  }
  const queue = all.filter((node) => !children.has(node) && !hasEdges(node));
  const isolated: T[] = [];
  while (queue.length > 0) {
    const node = queue.pop() as T;
    isolated.push(node);
    const parent = parentOf(node);
    if (parent != null) {
      const left = (children.get(parent) ?? 1) - 1;
      children.set(parent, left);
      // A parent joins the queue once, when its last child is taken.
      if (left === 0 && !hasEdges(parent)) queue.push(parent);
    }
  }
  return isolated;
}
