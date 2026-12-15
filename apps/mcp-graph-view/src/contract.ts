import type { CytoscapeGraph } from "@infrascan/cytoscape-serializer";

/**
 * How the page and the server talk. A tool that shows a graph returns its
 * graph argument in its result's structuredContent, and the page calls the
 * app-only tool GRAPH_ELEMENTS_TOOL with it for the elements to draw, so the
 * elements never reach the model's context.
 */

/** The app-only tool the page calls, with `{ graph }`, for the elements. */
export const GRAPH_ELEMENTS_TOOL = "get_graph_elements";

/**
 * A result the page shows: the graph argument that reads the graph, which
 * the page passes to GRAPH_ELEMENTS_TOOL as it is.
 */
export interface ShowGraphContent {
  graph: Record<string, unknown>;
}

/** What GRAPH_ELEMENTS_TOOL returns. */
export interface GraphElementsContent {
  /** What the graph is, in the user's terms, e.g. prod: no-pr-previews (v3). */
  title: string;
  elements: CytoscapeGraph[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value != null && !Array.isArray(value);
}

export function isShowGraphContent(value: unknown): value is ShowGraphContent {
  return isRecord(value) && isRecord(value.graph);
}

export function isGraphElementsContent(
  value: unknown,
): value is GraphElementsContent {
  return (
    isRecord(value) &&
    typeof value.title === "string" &&
    Array.isArray(value.elements)
  );
}
