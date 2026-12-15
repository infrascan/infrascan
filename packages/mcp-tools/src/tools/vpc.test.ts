import { test } from "tap";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Node } from "@infrascan/informational-serializer";
import { registerVpcResourceFilters } from "./vpc";
import {
  makeNode,
  makeState,
  resolveTo,
  callTool,
  TEST_GRAPH,
} from "./test-helpers";

const VPC = "vpc-aaa";
const OTHER_VPC = "vpc-bbb";

/** Builds a server over `nodes`, adding any VPC nodes they are parented by. */
function makeServer(nodes: Node[] = []) {
  const ids = new Set(nodes.map((node) => node.resource.id));
  const parents = [
    ...new Set(
      nodes
        .map((node) => node.$graph.parent)
        .filter((id): id is string => id != null && !ids.has(id)),
    ),
  ].map((id) => makeEc2Node("ec2-vpc", id));
  const state = makeState([...parents, ...nodes]);
  const server = new McpServer({ name: "test", version: "1.0.0" });
  registerVpcResourceFilters(server, resolveTo(state));
  return server;
}

/** A node of the given type, with `overrides` merged in (e.g. its component). */
function makeEc2Node(
  nodeType: string,
  id: string,
  overrides: Record<string, unknown> = {},
  parent?: string,
  label = id,
): Node {
  const node = makeNode(id, label, overrides as Partial<Node>);
  return { ...node, $graph: { ...node.$graph, nodeType, label, parent } };
}

function inVpc(nodeType: string, id: string, vpcId: string): Node {
  return makeEc2Node(nodeType, id, { network: { vpc: { id: vpcId } } }, vpcId);
}

interface ListResponse {
  counts: Record<string, number>;
  items: { id: string; type: string }[];
  total: number;
  nextCursor?: string;
}

/** Calls list_vpc_resources, returning the parsed page or the not-found text. */
async function listPage(
  server: McpServer,
  input: Record<string, unknown>,
): Promise<ListResponse | string> {
  return (await callTool(server, "list_vpc_resources", {
    graph: TEST_GRAPH,
    ...input,
  })) as ListResponse | string;
}

/** Calls list_vpc_resources and groups the first page's ids by type. */
async function listIds(
  server: McpServer,
  vpcId: string,
  types?: string[],
): Promise<Record<string, string[]> | string> {
  const page = await listPage(server, {
    vpcId,
    ...(types != null ? { types } : {}),
  });
  if (typeof page === "string") {
    return page;
  }
  const grouped: Record<string, string[]> = {};
  for (const { id, type } of page.items) {
    (grouped[type] ??= []).push(id);
  }
  return grouped;
}

// ---------------------------------------------------------------------------
// list_vpc_resources — resources recorded directly in the VPC
// ---------------------------------------------------------------------------

test("list_vpc_resources — groups the VPC resource ids by type", async (t) => {
  const server = makeServer([
    makeEc2Node("ec2-vpc", VPC),
    inVpc("ec2-route-table", "rtb-1", VPC),
    inVpc("ec2-route-table", "rtb-2", VPC),
    inVpc("ec2-network-acl", "acl-1", VPC),
    inVpc("ec2-network-acl", "acl-other", OTHER_VPC),
    makeEc2Node("ec2-network-interface", "eni-1", {}, VPC),
  ]);

  t.same(await listIds(server, VPC), {
    route_tables: ["rtb-1", "rtb-2"],
    network_acls: ["acl-1"],
    network_interfaces: ["eni-1"],
  });
});

test("list_vpc_resources — narrows to the requested types", async (t) => {
  const server = makeServer([
    inVpc("ec2-route-table", "rtb-1", VPC),
    inVpc("ec2-network-acl", "acl-1", VPC),
    inVpc("ec2-security-group", "sg-1", VPC),
  ]);

  t.same(await listIds(server, VPC, ["route_tables", "security_groups"]), {
    route_tables: ["rtb-1"],
    security_groups: ["sg-1"],
  });
});

test("list_vpc_resources — lists subnets by their subnet-… label", async (t) => {
  const server = makeServer([
    makeEc2Node("ec2-vpc", VPC),
    makeEc2Node(
      "ec2-subnet",
      "arn:aws:ec2:us-east-1:123456789012:subnet/subnet-abc",
      { network: { vpc: { id: VPC } } },
      undefined,
      "subnet-abc",
    ),
  ]);

  t.same(await listIds(server, VPC), { subnets: ["subnet-abc"] });
});

test("list_vpc_resources — rejects unknown types", async (t) => {
  const server = makeServer();
  await t.rejects(listIds(server, VPC, ["route_tablez"]));
});

test("list_vpc_resources — reports an unknown VPC", async (t) => {
  const server = makeServer([inVpc("ec2-route-table", "rtb-1", OTHER_VPC)]);
  t.match(await listIds(server, VPC), /No VPC or resources found/);
});

test("list_vpc_resources — reports a known VPC without matches", async (t) => {
  const server = makeServer([makeEc2Node("ec2-vpc", VPC)]);
  t.match(
    await listIds(server, VPC, ["route_tables"]),
    /No route_tables found in VPC/,
  );
});

// ---------------------------------------------------------------------------
// list_vpc_resources — resources resolved through references to the VPC
// ---------------------------------------------------------------------------

test("internet gateways — matches any attachment", async (t) => {
  const server = makeServer([
    makeEc2Node("ec2-internet-gateway", "igw-in", {
      internetGateway: {
        attachments: [{ vpcId: OTHER_VPC }, { vpcId: VPC }],
      },
    }),
    makeEc2Node("ec2-internet-gateway", "igw-out", {
      internetGateway: { attachments: [{ vpcId: OTHER_VPC }] },
    }),
  ]);

  t.same(await listIds(server, VPC), { internet_gateways: ["igw-in"] });
});

test("vpc peering connections — matches either side", async (t) => {
  const server = makeServer([
    makeEc2Node("ec2-vpc-peering-connection", "pcx-requester", {
      vpcPeeringConnection: { requester: { vpcId: VPC } },
    }),
    makeEc2Node("ec2-vpc-peering-connection", "pcx-accepter", {
      vpcPeeringConnection: { accepter: { vpcId: VPC } },
    }),
    makeEc2Node("ec2-vpc-peering-connection", "pcx-unrelated", {
      vpcPeeringConnection: {
        requester: { vpcId: OTHER_VPC },
        accepter: { vpcId: "vpc-ccc" },
      },
    }),
  ]);

  t.same(await listIds(server, VPC), {
    vpc_peering_connections: ["pcx-requester", "pcx-accepter"],
  });
});

test("transit gateways — resolves through VPC attachments", async (t) => {
  const server = makeServer([
    makeEc2Node("ec2-transit-gateway", "tgw-in"),
    makeEc2Node("ec2-transit-gateway", "tgw-out"),
    makeEc2Node("ec2-transit-gateway-attachment", "tgw-attach-1", {
      network: { vpc: { id: VPC } },
      transitGatewayAttachment: { transitGatewayId: "tgw-in" },
    }),
    makeEc2Node("ec2-transit-gateway-attachment", "tgw-attach-2", {
      network: { vpc: { id: OTHER_VPC } },
      transitGatewayAttachment: { transitGatewayId: "tgw-out" },
    }),
  ]);

  t.same(await listIds(server, VPC), {
    transit_gateway_attachments: ["tgw-attach-1"],
    transit_gateways: ["tgw-in"],
  });
});

test("managed prefix lists — resolves through route tables", async (t) => {
  const server = makeServer([
    makeEc2Node("ec2-managed-prefix-list", "pl-in"),
    makeEc2Node("ec2-managed-prefix-list", "pl-out"),
    makeEc2Node(
      "ec2-route-table",
      "rtb-1",
      {
        network: { vpc: { id: VPC } },
        routeTable: { routes: [{ destinationPrefixListId: "pl-in" }] },
      },
      VPC,
    ),
  ]);

  t.same(await listIds(server, VPC, ["managed_prefix_lists"]), {
    managed_prefix_lists: ["pl-in"],
  });
});

test("dhcp options — resolves through the VPC node", async (t) => {
  const server = makeServer([
    makeEc2Node("ec2-vpc", VPC, { vpc: { dhcpOptionsId: "dopt-in" } }),
    makeEc2Node("ec2-dhcp-options", "dopt-in"),
    makeEc2Node("ec2-dhcp-options", "dopt-out"),
  ]);

  t.same(await listIds(server, VPC), { dhcp_options: ["dopt-in"] });
});

test("flow logs — matches the VPC, its subnets and interfaces", async (t) => {
  const server = makeServer([
    makeEc2Node(
      "ec2-subnet",
      "arn:aws:ec2:us-east-1:123456789012:subnet/subnet-in",
      { network: { vpc: { id: VPC } } },
      undefined,
      "subnet-in",
    ),
    makeEc2Node("ec2-network-interface", "eni-in", {}, VPC),
    makeEc2Node("ec2-flow-log", "fl-vpc", { flowLog: { resourceId: VPC } }),
    makeEc2Node("ec2-flow-log", "fl-subnet", {
      flowLog: { resourceId: "subnet-in" },
    }),
    makeEc2Node("ec2-flow-log", "fl-eni", {
      flowLog: { resourceId: "eni-in" },
    }),
    makeEc2Node("ec2-flow-log", "fl-other", {
      flowLog: { resourceId: OTHER_VPC },
    }),
  ]);

  t.same(await listIds(server, VPC, ["flow_logs"]), {
    flow_logs: ["fl-vpc", "fl-subnet", "fl-eni"],
  });
});

test("elastic ips — resolves through network interfaces", async (t) => {
  const server = makeServer([
    makeEc2Node("ec2-network-interface", "eni-in", {}, VPC),
    makeEc2Node("ec2-elastic-ip", "eipalloc-in", {
      elasticIp: { networkInterfaceId: "eni-in" },
    }),
    makeEc2Node("ec2-elastic-ip", "eipalloc-unassociated", { elasticIp: {} }),
  ]);

  t.same(await listIds(server, VPC, ["elastic_ips"]), {
    elastic_ips: ["eipalloc-in"],
  });
});

// ---------------------------------------------------------------------------
// list_vpc_resources — pagination
// ---------------------------------------------------------------------------

test("list_vpc_resources — pages through every resource with the cursor", async (t) => {
  const interfaces = Array.from({ length: 120 }, (_, i) =>
    makeEc2Node("ec2-network-interface", `eni-${i}`, {}, VPC),
  );
  const server = makeServer([
    inVpc("ec2-route-table", "rtb-1", VPC),
    ...interfaces,
  ]);

  const seen: string[] = [];
  let page = (await listPage(server, {
    vpcId: VPC,
    limit: 50,
  })) as ListResponse;
  t.same(page.counts, { route_tables: 1, network_interfaces: 120 });
  t.equal(page.total, 121);
  seen.push(...page.items.map((item) => item.id));
  while (page.nextCursor != null) {
    page = (await listPage(server, {
      vpcId: VPC,
      limit: 50,
      cursor: page.nextCursor,
    })) as ListResponse;
    seen.push(...page.items.map((item) => item.id));
  }

  t.equal(seen.length, 121, "every resource once");
  t.equal(new Set(seen).size, 121, "no duplicates");
  t.equal(seen[0], "rtb-1", "ordered by type");
});

test("list_vpc_resources — rejects a malformed cursor", async (t) => {
  const server = makeServer([inVpc("ec2-route-table", "rtb-1", VPC)]);
  await t.rejects(listPage(server, { vpcId: VPC, cursor: "garbage" }));
});
