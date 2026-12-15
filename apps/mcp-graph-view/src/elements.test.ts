import type {
  CytoscapeGraph,
  CytoscapeNode,
} from "@infrascan/cytoscape-serializer";
import t from "tap";
import {
  collapsedCount,
  describeCounts,
  detailRows,
  selectionContext,
  toDrawn,
  type DrawnNodeData,
} from "./elements.ts";

const REGION = "123456789012-eu-west-1";

function node(
  id: string,
  {
    subcategory,
    tags,
  }: { subcategory?: string; tags?: { key: string; value: string }[] } = {},
): CytoscapeNode {
  return {
    group: "nodes",
    data: {
      id,
      name: id,
      type: "lambda-function",
      $metadata: { version: "0.1.0", timestamp: 1 },
      $graph: {
        id,
        label: id,
        nodeType: "lambda-function",
        nodeClass: "visual",
      },
      tenant: { provider: "aws", tenantId: "123456789012" },
      location: { code: "eu-west-1" },
      resource: { id, name: id, category: "lambda", subcategory },
      ...(tags == null ? {} : { tags }),
    } as CytoscapeNode["data"],
  };
}

const collapsed = node(`${REGION}-pr-previews`, {
  subcategory: "pr-previews",
  tags: [{ key: "pr-previews::count", value: "12" }],
});

t.test("collapsedCount", async (t) => {
  t.equal(collapsedCount(collapsed.data), 12);
  t.equal(collapsedCount(node("api").data), undefined, "no rule made it");
  t.equal(
    collapsedCount(
      node("api", { tags: [{ key: "pr-previews::count", value: "3" }] }).data,
    ),
    undefined,
    "a count tag that is not its rule's",
  );
  t.equal(
    collapsedCount(
      node("x", {
        subcategory: "r",
        tags: [{ key: "r::count", value: "many" }],
      }).data,
    ),
    undefined,
    "a count that is not a number",
  );
});

t.test("toDrawn labels collapsed nodes and leaves others", async (t) => {
  const plain = node("api");
  const edge: CytoscapeGraph = {
    group: "edges",
    data: { id: "e", name: "calls", source: "api", target: collapsed.data.id },
  };
  const before = structuredClone([plain, collapsed, edge]);
  const drawn = toDrawn([plain, collapsed, edge]);

  t.equal(drawn[0], plain, "returns a plain node as it is");
  t.equal(drawn[2], edge, "returns an edge as it is");
  t.match(drawn[1].data, { name: "pr-previews (12)", collapsed: 12 });
  t.same([plain, collapsed, edge], before, "changes nothing given");
});

t.test("describeCounts", async (t) => {
  t.equal(describeCounts([]), "0 resources, 0 relationships");
  t.equal(
    describeCounts([
      node("a"),
      node("b"),
      {
        group: "edges",
        data: { id: "e", name: "calls", source: "a", target: "b" },
      },
    ]),
    "2 resources, 1 relationship",
  );
});

t.test("detailRows and selectionContext", async (t) => {
  const [drawn] = toDrawn([collapsed]);
  const data = drawn.data as DrawnNodeData;
  t.same(detailRows(data), [
    ["Name", "pr-previews (12)"],
    ["Type", "lambda-function"],
    ["Category", "lambda"],
    ["Collapsed", "12 resources"],
    ["Id", `${REGION}-pr-previews`],
    ["Account", "123456789012"],
    ["Region", "eu-west-1"],
  ]);
  t.equal(
    selectionContext("prod: no-pr-previews (v3)", data),
    `In the Infrascan graph of prod: no-pr-previews (v3), the user has selected a resource. Name: pr-previews (12); Type: lambda-function; Category: lambda; Collapsed: 12 resources; Id: ${REGION}-pr-previews; Account: 123456789012; Region: eu-west-1.`,
  );
});
