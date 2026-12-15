import type {
  CytoscapeGraph,
  CytoscapeNode,
} from "@infrascan/cytoscape-serializer";

type NodeData = CytoscapeNode["data"];

/** A node drawn by the page: collapsed nodes carry their count. */
export type DrawnNodeData = NodeData & { collapsed?: number };

/**
 * How many nodes a reduce rule collapsed into this one, from the
 * `<rule id>::count` tag the reducer gives it; its rule id is its
 * subcategory. Undefined for a node no rule made.
 */
export function collapsedCount(node: NodeData): number | undefined {
  const rule = node.resource?.subcategory;
  if (rule == null) return undefined;
  const tag = node.tags?.find(({ key }) => key === `${rule}::count`);
  const count = Number(tag?.value);
  return Number.isInteger(count) && count > 0 ? count : undefined;
}

/**
 * The elements as the page draws them: a collapsed node is labelled with
 * its rule and how many nodes it holds, e.g. pr-previews (12), instead of
 * its id, `<parent id>-<rule id>`. Leaves the elements given unchanged.
 */
export function toDrawn(elements: CytoscapeGraph[]): CytoscapeGraph[] {
  return elements.map((element) => {
    if (element.group !== "nodes") return element;
    const count = collapsedCount(element.data);
    if (count == null) return element;
    const data: DrawnNodeData = {
      ...element.data,
      name: `${element.data.resource.subcategory} (${count})`,
      collapsed: count,
    };
    return { ...element, data };
  });
}

/** How many resources and relationships the elements hold, in words. */
export function describeCounts(elements: CytoscapeGraph[]): string {
  const nodes = elements.filter((element) => element.group === "nodes").length;
  const edges = elements.length - nodes;
  return `${nodes} ${nodes === 1 ? "resource" : "resources"}, ${edges} ${
    edges === 1 ? "relationship" : "relationships"
  }`;
}

/** The rows the details panel shows for a node, label then value. */
export function detailRows(node: DrawnNodeData): [string, string][] {
  const rows: [string, string | undefined][] = [
    ["Name", node.name],
    ["Type", node.type],
    ["Category", node.resource?.category],
    [
      "Collapsed",
      node.collapsed == null ? undefined : `${node.collapsed} resources`,
    ],
    ["Id", node.resource?.id],
    ["Account", node.tenant?.tenantId],
    ["Region", node.location?.code],
  ];
  return rows.filter((row): row is [string, string] => row[1] != null);
}

/**
 * What the page tells the model when the user selects a node, so they can
 * ask about it without naming it.
 */
export function selectionContext(title: string, node: DrawnNodeData): string {
  const details = detailRows(node)
    .map(([label, value]) => `${label}: ${value}`)
    .join("; ");
  return `In the Infrascan graph of ${title}, the user has selected a resource. ${details}.`;
}
