import type { ScanState } from "./tools/state";

/** The most distinct values of one kind named in the instructions. */
const MAX_LISTED = 10;

function distinct(values: (string | undefined)[]): string[] {
  return [...new Set(values.filter((v): v is string => v != null && v !== ""))];
}

function list(noun: string, values: string[]): string | undefined {
  if (values.length === 0) return undefined;
  const shown = values.slice(0, MAX_LISTED).join(", ");
  const more =
    values.length > MAX_LISTED ? ` and ${values.length - MAX_LISTED} more` : "";
  return `${noun} ${shown}${more}`;
}

/**
 * One sentence on what the graph holds, so a model can tell whether a
 * question about a given account or region is in scope.
 */
function describeScope(state: ScanState): string {
  const { nodes } = state.graph;
  if (nodes.length === 0) {
    return "This graph is empty: the scan found no resources.";
  }
  const scope = [
    list("provider", distinct(nodes.map((node) => node.tenant?.provider))),
    list("accounts", distinct(nodes.map((node) => node.tenant?.tenantId))),
    list("regions", distinct(nodes.map((node) => node.location?.code))),
  ].filter((part): part is string => part != null);
  const resources = `${nodes.length} resource${nodes.length === 1 ? "" : "s"}`;
  return scope.length > 0
    ? `This graph holds ${resources} across ${scope.join("; ")}.`
    : `This graph holds ${resources}.`;
}

/**
 * The server instructions: what the tools are for and when to reach for them.
 * MCP clients such as Claude Code put them in the model's context, which is
 * what lets a model use the tools for a question about the user's
 * infrastructure that does not mention Infrascan.
 *
 * createInfrascanMcpServer sets them. A server that offers the tools through
 * registerTools can pass them in its own instructions.
 */
export function buildServerInstructions(state: ScanState): string {
  return [
    `Infrascan: a read-only graph of the user's own cloud infrastructure, where each node is a resource (e.g. a Lambda function, ECS service, load balancer, S3 bucket, subnet or security group) and each edge a relationship between two of them. ${describeScope(
      state,
    )}`,
    "Use these tools whenever the user asks about their cloud infrastructure, even without mentioning Infrascan: which resources they have and where; what a resource is connected to, can access or is accessed by (IAM permissions, network paths, triggers); what an IP address, CIDR block or DNS name belongs to; what is in a VPC and how its traffic is routed and allowed (subnets, security groups, route tables, network ACLs, gateways); or what a change to one resource would affect. Look in the graph before guessing or asking the user to run cloud CLI commands.",
    "To find ids, use search_infrastructure (by name, DNS name, IP address or CIDR block, region, account, category, security group, subnet or load balancer) or list_vpc_resources (by VPC id); get_available_categories lists the values of the category filter. Follow relationships with get_neighbouring_node_ids, and read full detail with get_infrastructure_entities.",
    "The graph is a point-in-time scan read from a file, not a live view, and the tools make no cloud API calls. A resource can have changed since the scan or not have been scanned: say so rather than concluding it does not exist.",
  ].join("\n\n");
}
