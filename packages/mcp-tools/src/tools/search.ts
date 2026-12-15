import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import Matcher from "cidr-matcher";
import * as z from "zod";
import type { Node } from "@infrascan/informational-serializer";
import type { ResolveState } from "./state";
import { graphInput } from "./graph-input";
import { READ_ONLY_ANNOTATIONS } from "./annotations";
import {
  PAGINATION_DESCRIPTION,
  paginate,
  paginationInput,
} from "./pagination";
import {
  buildFlexibleMatcher,
  isECSTaskNode,
  supportedMatchersSchema,
  type SupportedMatchers,
} from "./types";

/**
 * search_infrastructure: the summary half of the summary/detail split. Each filter is
 * one attribute of a node; a node must match every filter given. Adding a
 * filter means adding a schema field and a matcher below, not a new tool.
 */

const text = (description: string) =>
  z.string().min(1).max(256).optional().describe(description);

const filters = {
  id: z
    .string()
    .min(1)
    .max(2048)
    .optional()
    .describe(
      "The resource id, usually an ARN, e.g. arn:aws:lambda:us-east-1:123456789012:function:orders-api, or a pattern such as arn:aws:lambda:*:*:function:orders-* when match is glob. Matched as set by match. A glob * does not match across a /, so give each /-separated part of an id its own pattern, or use regex.",
    ),
  name: text(
    "The resource name, e.g. orders-api, or a pattern such as orders-* when match is glob. Matched as set by match.",
  ),
  domain: text(
    "A DNS name the node serves, e.g. api.example.com, or a pattern such as *.example.com when match is glob. Matched as set by match; a trailing dot on a recorded name is ignored.",
  ),
  region: text("The region the node is in, e.g. us-east-1, eu-west-1."),
  zone: text("An availability zone the node is in, e.g. us-east-1a."),
  account: text("The account the node belongs to, e.g. 123456789012."),
  category: text(
    "The node category, e.g. compute. Use summarise_infrastructure for the categories in the graph.",
  ),
  cidr: z
    .array(z.string().min(1).max(64))
    .min(1)
    .max(20)
    .optional()
    .describe(
      'IP addresses or CIDR blocks, IPv4 or IPv6, e.g. ["10.0.1.0/24", "10.0.2.15"]. Matches nodes with an assigned address (including ECS task container addresses) in any of them.',
    ),
  securityGroup: text(
    "A security group id the node is attached to, e.g. sg-0123456789abcdef0.",
  ),
  loadBalancer: text(
    "The name (not the ARN) of a load balancer the node is registered with, e.g. my-load-balancer. Matched as set by match.",
  ),
  subnet: text("A subnet id the node targets, e.g. subnet-0123456789abcdef0."),
};

type Filters = {
  [K in keyof typeof filters]?: NonNullable<z.infer<(typeof filters)[K]>>;
};

/** Thrown for a filter value that cannot be used; the message reaches the model. */
class InvalidFilterError extends Error {}

/**
 * Splits an assigned address field into individual addresses. Resources with
 * several addresses (e.g. NAT gateways) record them comma-joined in one string.
 */
function splitAddresses(value: string | undefined): string[] {
  return (
    value
      ?.split(",")
      .map((addr) => addr.trim())
      .filter((addr) => addr.length > 0) ?? []
  );
}

/** Every IPv4 and IPv6 address assigned to the node, including ECS task container interfaces. */
function assignedAddresses(node: Node): string[] {
  const addresses = [
    ...splitAddresses(node.network?.assignedAddresses?.ipv4),
    ...splitAddresses(node.network?.assignedAddresses?.ipv6),
  ];
  const isEcsTask = isECSTaskNode(node);
  if (isEcsTask) {
    node.ecs.task?.containers?.forEach((container) =>
      container.networkInterfaces?.forEach((netInterface) => {
        if (netInterface.privateIpv4Address != null) {
          addresses.push(netInterface.privateIpv4Address);
        }
      }),
    );
  }
  return addresses;
}

/** A bare address is the block holding only that address. */
function toBlock(value: string): string {
  const trimmed = value.trim();
  const isAlreadyBlock = trimmed.includes("/");
  if (isAlreadyBlock) return trimmed;
  return `${trimmed}/${trimmed.includes(":") ? 128 : 32}`;
}

function cidrMatcher(values: string[]): (node: Node) => boolean {
  let matcher: Matcher;
  try {
    matcher = new Matcher(values.map(toBlock));
  } catch {
    throw new InvalidFilterError(
      `Invalid cidr ${JSON.stringify(
        values,
      )}: expected IP addresses or CIDR blocks, e.g. 10.0.0.0/16 or 10.0.2.15.`,
    );
  }
  return (node) =>
    assignedAddresses(node).some((addr) => {
      try {
        return matcher.contains(addr);
      } catch {
        // cidr-matcher throws on recorded strings which are not IP addresses
        return false;
      }
    });
}

function patternMatcher(
  match: SupportedMatchers,
  pattern: string,
): (value: string) => boolean {
  try {
    return buildFlexibleMatcher(match, pattern);
  } catch (err) {
    throw new InvalidFilterError(
      `Invalid ${match} pattern ${pattern}: ${
        err instanceof Error ? err.message : String(err)
      }`,
    );
  }
}

/** Builds each given filter's node test once per call. */
const matchers: {
  [K in keyof Filters]-?: (
    value: NonNullable<Filters[K]>,
    match: SupportedMatchers,
  ) => (node: Node) => boolean;
} = {
  // The node reducer plugin's rules match $graph.id the same way, so an id
  // pattern here finds the nodes such a rule would collapse.
  id: (id, match) => {
    const matches = patternMatcher(match, id);
    return (node) => matches(node.$graph.id);
  },
  name: (name, match) => {
    const matches = patternMatcher(match, name);
    return (node) => matches(node.resource.name);
  },
  domain: (domain, match) => {
    const matches = patternMatcher(match, domain);
    return (node) =>
      node.dns?.domains?.some((recorded) =>
        matches(recorded.endsWith(".") ? recorded.slice(0, -1) : recorded),
      ) ?? false;
  },
  region: (region) => (node) => node.location?.code === region,
  zone: (zone) => (node) => node.location?.zone?.includes(zone) ?? false,
  account: (account) => (node) => node.tenant?.tenantId === account,
  category: (category) => (node) => node.resource.category === category,
  cidr: cidrMatcher,
  securityGroup: (securityGroup) => (node) =>
    node.network?.securityGroups?.includes(securityGroup) ?? false,
  loadBalancer: (loadBalancer, match) => {
    const matches = patternMatcher(match, loadBalancer);
    return (node) =>
      node.loadBalancers?.some((lb) => lb.name != null && matches(lb.name)) ??
      false;
  },
  subnet: (subnet) => (node) =>
    node.network?.targetSubnets?.includes(subnet) ?? false,
};

function textResult(message: string) {
  return { content: [{ type: "text" as const, text: message }] };
}

export function registerSearchInfrastructure(
  server: McpServer,
  resolveState: ResolveState,
) {
  server.registerTool(
    "search_infrastructure",
    {
      title: "Search infrastructure resources",
      description: `Searches the user's scanned cloud infrastructure for resources (Lambda functions, EC2 instances, ECS services, load balancers, buckets, subnets, etc.) by id, name, DNS name, IP address or CIDR block, region, availability zone, account, category, security group, load balancer or subnet. Use it to find what a name, domain or IP address belongs to, or which resources sit in a place or network. Returns summaries (id, name, nodeType, category) in graph order. A node must match every filter given; omit them all to page through every node. Use get_infrastructure_entities for the full detail of the ids you need. ${PAGINATION_DESCRIPTION}`,
      inputSchema: {
        ...filters,
        match: supportedMatchersSchema
          .default("exact")
          .describe(
            "How id, name, domain and loadBalancer are matched: exact (default), glob (e.g. api-*) or regex.",
          ),
        ...paginationInput,
        ...graphInput,
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ limit, cursor, match, graph, ...given }) => {
      const state = await resolveState(graph);
      const active = (Object.keys(matchers) as (keyof Filters)[]).flatMap(
        (key) => (given[key] == null ? [] : [{ key, value: given[key] }]),
      );
      let tests: ((node: Node) => boolean)[];
      try {
        tests = active.map(({ key, value }) =>
          (
            matchers[key] as (
              value: unknown,
              match: SupportedMatchers,
            ) => (node: Node) => boolean
          )(value, match),
        );
      } catch (err) {
        if (err instanceof InvalidFilterError) {
          return { ...textResult(err.message), isError: true };
        }
        throw err;
      }

      const found =
        tests.length === 0
          ? state.graph.nodes
          : state.graph.nodes.filter((node) =>
              tests.every((matches) => matches(node)),
            );

      if (found.length === 0) {
        const described = active
          .map(({ key, value }) => `${key} ${String(value)}`)
          .join(", ");
        return textResult(
          `No nodes found matching ${described}. Drop a filter to widen the search.`,
        );
      }
      // Summarise only the page returned, not every node found.
      const page = paginate(found, { limit, cursor });
      return textResult(
        JSON.stringify({
          ...page,
          items: page.items.map((node) => ({
            id: node.resource.id,
            name: node.resource.name,
            nodeType: node.$graph.nodeType,
            category: node.resource.category,
          })),
        }),
      );
    },
  );
}
