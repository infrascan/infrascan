import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as z from "zod";
import type { Node } from "@infrascan/informational-serializer";
import type {
  EgressOnlyInternetGatewayState,
  ElasticIpState,
  FlowLogState,
  InternetGatewayState,
  RouteTableState,
  TransitGatewayAttachmentState,
  VpcPeeringConnectionState,
  VpcState,
  VpnGatewayState,
} from "@infrascan/aws-ec2-scanner";
import type { ResolveState, ScanState } from "./state";
import { graphInput } from "./graph-input";
import { READ_ONLY_ANNOTATIONS } from "./annotations";
import {
  PAGINATION_DESCRIPTION,
  paginate,
  paginationInput,
} from "./pagination";

/**
 * Tools for filtering the EC2 networking resources which belong to a VPC.
 *
 * One tool covers every resource kind, keeping the tool list short:
 * `list_vpc_resources` returns the ids in a VPC by kind (compact and paged with
 * the shared cursor, so a large VPC does not flood the context), and
 * `get_infrastructure_entities` returns the full nodes for chosen ids. Nodes are matched on
 * their `$graph.nodeType`, and
 * the AWS response for each resource is carried in a component named after it
 * (e.g. `routeTable`, `networkAcl`).
 *
 * Most resources record their VPC in `network.vpc.id` (and are parented by
 * it). Resources which sit under the region instead are resolved through the
 * fields that reference the VPC, see `inVpc` on each kind.
 */

type Component<T> = Partial<T> & Node;

/** True when the node records the VPC as its own, or is parented by it. */
function directlyInVpc(node: Node, vpcId: string): boolean {
  return node.network?.vpc?.id === vpcId || node.$graph.parent === vpcId;
}

function nodesOfType(state: ScanState, nodeType: string): Node[] {
  return state.graph.nodes.filter((node) => node.$graph.nodeType === nodeType);
}

/**
 * Ids of the subnets (`subnet-…`, the node label) and network interfaces in
 * the VPC. Flow logs and Elastic IPs reference these rather than the VPC.
 */
function idsInVpc(state: ScanState, vpcId: string): Set<string> {
  const ids = new Set<string>([vpcId]);
  for (const node of state.graph.nodes) {
    const { nodeType, label } = node.$graph;
    const isSubnetOrInterface =
      nodeType === "ec2-subnet" || nodeType === "ec2-network-interface";
    const isInVpc = directlyInVpc(node, vpcId);
    if (isSubnetOrInterface && isInVpc) {
      ids.add(label);
      ids.add(node.resource.id);
    }
  }
  return ids;
}

interface VpcResourceKind {
  /** The key used in list_vpc_resources' `types` filter and its grouped output. */
  type: string;
  nodeType: string;
  /** What the resource tells the model, included in the tool descriptions. */
  summary: string;
  inVpc: (node: Node, vpcId: string, state: ScanState) => boolean;
}

function attachedToVpc(
  attachments: { vpcId?: string }[] | undefined,
  vpcId: string,
): boolean {
  return attachments?.some((attachment) => attachment.vpcId === vpcId) ?? false;
}

export const VPC_RESOURCE_KINDS: VpcResourceKind[] = [
  {
    type: "subnets",
    nodeType: "ec2-subnet",
    summary:
      "Subnets carry their CIDR blocks, availability zone and public IP on launch settings.",
    inVpc: directlyInVpc,
  },
  {
    type: "security_groups",
    nodeType: "ec2-security-group",
    summary:
      "Security groups carry their inbound (network.rules) and outbound (network.egressRules) rules.",
    inVpc: directlyInVpc,
  },
  {
    type: "route_tables",
    nodeType: "ec2-route-table",
    summary:
      "Route tables carry their routes with AWS target fields, subnet associations and whether they are the main table (used by subnets without an explicit association).",
    inVpc: directlyInVpc,
  },
  {
    type: "network_acls",
    nodeType: "ec2-network-acl",
    summary:
      "Network ACLs carry their numbered allow/deny entries for inbound and outbound traffic, and the subnets they apply to.",
    inVpc: directlyInVpc,
  },
  {
    type: "network_interfaces",
    nodeType: "ec2-network-interface",
    summary:
      "Network interfaces carry their type, owner/requester, attachment, subnet, addresses and Elastic IP.",
    inVpc: directlyInVpc,
  },
  {
    type: "nat_gateways",
    nodeType: "ec2-nat-gateway",
    summary:
      "NAT gateways carry their connectivity type (public/private), subnet and addresses.",
    inVpc: directlyInVpc,
  },
  {
    type: "vpc_endpoints",
    nodeType: "ec2-vpc-endpoint",
    summary:
      "VPC endpoints carry their type, service name, route tables, subnets, interfaces and DNS entries; the endpoint policy is in resource.policy.",
    inVpc: directlyInVpc,
  },
  {
    type: "internet_gateways",
    nodeType: "ec2-internet-gateway",
    summary: "Internet gateways carry their VPC attachments.",
    inVpc: (node, vpcId) =>
      attachedToVpc(
        (node as Component<InternetGatewayState>).internetGateway?.attachments,
        vpcId,
      ),
  },
  {
    type: "egress_only_internet_gateways",
    nodeType: "ec2-egress-only-internet-gateway",
    summary:
      "Egress-only internet gateways (IPv6 outbound only) carry their VPC attachments.",
    inVpc: (node, vpcId) =>
      attachedToVpc(
        (node as Component<EgressOnlyInternetGatewayState>)
          .egressOnlyInternetGateway?.attachments,
        vpcId,
      ),
  },
  {
    type: "vpn_gateways",
    nodeType: "ec2-vpn-gateway",
    summary:
      "Virtual private gateways carry their type, Amazon side ASN and VPC attachments.",
    inVpc: (node, vpcId) =>
      attachedToVpc(
        (node as Component<VpnGatewayState>).vpnGateway?.attachments,
        vpcId,
      ),
  },
  {
    type: "vpc_peering_connections",
    nodeType: "ec2-vpc-peering-connection",
    summary:
      "VPC peering connections carry their status and the requester and accepter VPCs (account, region, CIDRs). Matches the VPC on either side.",
    inVpc: (node, vpcId) => {
      const peering = (node as Component<VpcPeeringConnectionState>)
        .vpcPeeringConnection;
      return (
        peering?.requester?.vpcId === vpcId ||
        peering?.accepter?.vpcId === vpcId
      );
    },
  },
  {
    type: "transit_gateway_attachments",
    nodeType: "ec2-transit-gateway-attachment",
    summary:
      "Transit gateway attachments carry the transit gateway, the attached resource and the associated transit gateway route table.",
    inVpc: directlyInVpc,
  },
  {
    type: "transit_gateways",
    nodeType: "ec2-transit-gateway",
    summary:
      "Transit gateways carry their options, default route tables and CIDRs. Listed for a VPC when one of their attachments is to that VPC.",
    inVpc: (node, vpcId, state) =>
      nodesOfType(state, "ec2-transit-gateway-attachment").some(
        (attachment) =>
          directlyInVpc(attachment, vpcId) &&
          (attachment as Component<TransitGatewayAttachmentState>)
            .transitGatewayAttachment?.transitGatewayId === node.resource.id,
      ),
  },
  {
    type: "managed_prefix_lists",
    nodeType: "ec2-managed-prefix-list",
    summary:
      "Managed prefix lists carry their name, owner and (for customer managed lists) CIDR entries. Listed for a VPC when one of its route tables routes to them.",
    inVpc: (node, vpcId, state) =>
      nodesOfType(state, "ec2-route-table").some(
        (table) =>
          directlyInVpc(table, vpcId) &&
          (table as Component<RouteTableState>).routeTable?.routes?.some(
            (route) => route.destinationPrefixListId === node.resource.id,
          ),
      ),
  },
  {
    type: "dhcp_options",
    nodeType: "ec2-dhcp-options",
    summary:
      "DHCP option sets carry their configurations (domain name, name servers, NTP servers). Listed for the VPC they are associated with.",
    inVpc: (node, vpcId, state) => {
      const vpc = state.nodeMap[vpcId] as Component<VpcState> | undefined;
      const dhcpOptionsId =
        vpc?.vpc?.dhcpOptionsId ?? vpc?.network?.vpc?.dhcpOptionsId;
      return dhcpOptionsId != null && dhcpOptionsId === node.resource.id;
    },
  },
  {
    type: "flow_logs",
    nodeType: "ec2-flow-log",
    summary:
      "Flow logs carry the logged resource, traffic type and destination. Listed for a VPC when they log the VPC itself or one of its subnets or network interfaces.",
    inVpc: (node, vpcId, state) => {
      const resourceId = (node as Component<FlowLogState>).flowLog?.resourceId;
      return resourceId != null && idsInVpc(state, vpcId).has(resourceId);
    },
  },
  {
    type: "elastic_ips",
    nodeType: "ec2-elastic-ip",
    summary:
      "Elastic IPs carry their public IP and the network interface or instance they are associated with. Listed for a VPC when associated with one of its network interfaces.",
    inVpc: (node, vpcId, state) => {
      const interfaceId = (node as Component<ElasticIpState>).elasticIp
        ?.networkInterfaceId;
      return interfaceId != null && idsInVpc(state, vpcId).has(interfaceId);
    },
  },
];

function textResult(text: string) {
  return { content: [{ type: "text" as const, text }] };
}

/** Node types of the VPC resources, whose labels hold their short AWS id. */
export const VPC_NODE_TYPES: ReadonlySet<string> = new Set(
  VPC_RESOURCE_KINDS.map((kind) => kind.nodeType),
);

const kindNames = VPC_RESOURCE_KINDS.map((kind) => kind.type) as [
  string,
  ...string[],
];

function registerListVpcResources(
  server: McpServer,
  resolveState: ResolveState,
) {
  server.registerTool(
    "list_vpc_resources",
    {
      title: "List VPC networking resources",
      description: `Lists the networking resources of a VPC in the user's scanned AWS infrastructure. Use it for questions about how a VPC's traffic is routed and allowed, or what is attached to it. Items are { id, type }, ordered by type, with the count of each type in counts. Use this first to orient around a VPC, then pass the IDs to get_infrastructure_entities for the details. Optionally narrow to specific types. ${PAGINATION_DESCRIPTION} ${VPC_RESOURCE_KINDS.map(
        (kind) => `${kind.type}: ${kind.summary}`,
      ).join(" ")}`,
      inputSchema: {
        vpcId: z
          .string()
          .startsWith("vpc-")
          .describe("The VPC ID e.g. vpc-0123456789abcdef0"),
        types: z
          .array(z.enum(kindNames))
          .optional()
          .describe("Only list these resource types. Omit to list every type."),
        ...paginationInput,
        ...graphInput,
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ vpcId, types, limit, cursor, graph }) => {
      const state = await resolveState(graph);
      const kinds =
        types == null || types.length === 0
          ? VPC_RESOURCE_KINDS
          : VPC_RESOURCE_KINDS.filter((kind) => types.includes(kind.type));
      const items: { id: string; type: string }[] = [];
      const counts: Record<string, number> = {};
      for (const kind of kinds) {
        const ids = nodesOfType(state, kind.nodeType)
          .filter((node) => kind.inVpc(node, vpcId, state))
          .map((node) => node.$graph.label);
        if (ids.length > 0) {
          counts[kind.type] = ids.length;
          items.push(...ids.map((id) => ({ id, type: kind.type })));
        }
      }
      if (items.length === 0) {
        return textResult(
          state.nodeMap[vpcId] == null
            ? `No VPC or resources found for ${vpcId}. VPC IDs are exact, e.g. vpc-0123456789abcdef0.`
            : `No ${
                types?.join(", ") ?? "networking resources"
              } found in VPC ${vpcId}.`,
        );
      }
      return textResult(
        JSON.stringify({ counts, ...paginate(items, { limit, cursor }) }),
      );
    },
  );
}

export function registerVpcResourceFilters(
  server: McpServer,
  resolveState: ResolveState,
) {
  registerListVpcResources(server, resolveState);
}
