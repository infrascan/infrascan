import type { CytoscapeGraph } from "@infrascan/cytoscape-serializer";

/**
 * Drops edges whose source or target is not a node in the graph. Cytoscape refuses to build a graph holding such an
 * edge, so one dangling edge (e.g. to a resource that was not scanned) would stop the whole page from rendering.
 */
export function filterDanglingEdges(elements: CytoscapeGraph[]): {
  elements: CytoscapeGraph[];
  removed: number;
} {
  const nodeIds = new Set<string>();
  for (const element of elements) {
    if (element.group === "nodes") {
      nodeIds.add(element.data.id);
    }
  }

  const filtered = elements.filter(
    (element) =>
      element.group !== "edges" ||
      (nodeIds.has(element.data.source) && nodeIds.has(element.data.target)),
  );
  return { elements: filtered, removed: elements.length - filtered.length };
}
