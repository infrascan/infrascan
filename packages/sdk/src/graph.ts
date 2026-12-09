import debug from "debug";
import jmespath from "jmespath";
import minimatch from "minimatch";
import { EdgeConflictError, NodeConflictError } from "@infrascan/core";
import type {
  GetGlobalStateForServiceFunction,
  ResolveStateForServiceFunction,
  SelectedNode,
  SelectedEdge,
  Graph,
  BaseState,
  Logger,
  ScanMetadata,
} from "@infrascan/shared-types";
import { IAMStorage } from "./aws/helpers/iam";
import type { StoredRole } from "./aws/helpers/iam";
import type { ServiceNodesMap } from "./index";

const graphDebug = debug("sdk:graph");

/**
 * Parameters required to convert a scan output into an infrastructure graph.
 */
export type GenerateGraphOptions = {
  /**
   * A list of scan outputs. This allows scans over many accounts to be composed into a single graph.
   */
  scanMetadata: ScanMetadata[];
  /**
   * Function used to retrieve the state from the scan.
   * This should be the same as the corresponding callback given to scan.
   */
  resolveStateForServiceCall: ResolveStateForServiceFunction;
  /**
   * Callback to retrieve global state for a service and function. This allows for links to be resolved
   * across account boundaries.
   */
  getGlobalStateForServiceAndFunction: GetGlobalStateForServiceFunction;
};

export { SelectedNode, GetGlobalStateForServiceFunction, Graph };

export const AWS_ACCOUNT_SERVICE_KEY = "AWS-Account";
export function buildAccountNode(account: string): BaseState {
  const humanReadableAccountName = `AWS Account ${account}`;
  return {
    $graph: {
      id: account,
      label: humanReadableAccountName,
      nodeClass: "visual",
      nodeType: AWS_ACCOUNT_SERVICE_KEY,
    },
    $metadata: {
      version: "0.1.0",
      timestamp: Date.now(),
    },
    tenant: {
      provider: "aws",
      tenantId: account,
    },
    resource: {
      id: account,
      category: "account",
      name: humanReadableAccountName,
    },
  };
}

export const AWS_REGION_SERVICE_KEY = "AWS-Region";
export function buildRegionNode(account: string, region: string): BaseState {
  const humanReadableRegionName = `${region} (${account})`;
  return {
    $graph: {
      id: `${account}-${region}`,
      label: humanReadableRegionName,
      nodeType: AWS_REGION_SERVICE_KEY,
      nodeClass: "visual",
      parent: account,
    },
    $metadata: {
      version: "0.1.0",
      timestamp: Date.now(),
    },
    tenant: {
      provider: "aws",
      tenantId: account,
    },
    location: {
      code: region,
    },
    resource: {
      id: `${account}-${region}`,
      category: "account",
      name: humanReadableRegionName,
    },
  };
}

/**
 * Add a node into the graph logging any errors that the graph module throws.
 * @param graph The in-memory graph
 * @param node The node to insert into the graph
 * @param service The service that the node belongs to
 */
export function addNodeToGraphUnchecked<T extends BaseState>(
  graph: Graph,
  node: T,
  logger: Logger = console,
) {
  try {
    graph.addNode(node);
  } catch (err: unknown) {
    if (err instanceof NodeConflictError) {
      graphDebug(err.message);
    } else if (err instanceof Error) {
      logger.warn(
        `An error occurred while inserting node ${node.$graph.id} into graph. ${err.message}`,
      );
    } else {
      logger.warn(
        `An unexpected error occurred while inserting node ${node.$graph.id} into graph.`,
      );
    }
  }
}

/**
 * Add an edge to the graph logging any errors that the graph module throws.
 * @param graph The in-memory graph
 * @param edge The edge to insert into the graph
 */
export function addEdgeToGraphUnchecked(
  graph: Graph,
  edge: SelectedEdge,
  logger: Logger = console,
) {
  try {
    graph.addEdge({
      source: edge.source,
      target: edge.target,
      metadata: Object.assign(edge.metadata ?? {}, edge.metadata),
    });
  } catch (err: unknown) {
    if (err instanceof EdgeConflictError) {
      graphDebug(err.message);
    } else if (err instanceof Error) {
      logger.warn(
        `An error occurred while inserting edge ${edge.source}-${edge.target} into graph. ${err.message}`,
      );
    } else {
      logger.error(
        `An unexpected error occurred while inserting edge ${edge.source}-${edge.target} into graph.`,
      );
    }
  }
}

function getServiceFromArn(arn: string): string | undefined {
  const [, , service] = arn.split(":");
  return service;
}

function formatRoleEdge(
  source: string,
  target: string,
  name: string,
  /* eslint-disable @typescript-eslint/no-explicit-any */
  statement?: any,
  roleArn?: string,
): SelectedEdge {
  return {
    source,
    target,
    metadata: {
      roleArn,
      label: name,
      statement,
    },
  };
}

type PolicyStatement = {
  label: string;
  /* eslint-disable @typescript-eslint/no-explicit-any */
  statements: any[];
};

export function getStatementsForRole(role: StoredRole) {
  const inlineStatements: PolicyStatement[] =
    jmespath.search(
      role,
      "inlinePolicies[].{label:PolicyName,statements:PolicyDocument.Statement[]}",
    ) ?? [];
  const attachedStatements: PolicyStatement[] =
    jmespath.search(
      role,
      "attachedPolicies[].{label:PolicyName,statements:Document.Statement}",
    ) ?? [];
  return {
    inlineStatements: inlineStatements.flatMap((stmt) => stmt),
    attachedStatements: attachedStatements.flatMap((stmt) => stmt),
  };
}

/**
 * Given a resource glob in an iam policy, resolves the relevant resources
 * @param {string} resourceArnFromPolicy
 * @returns {string[]} relevant arns
 */
export async function resolveResourceGlob(
  resourceArnFromPolicy: string,
  nodesMap: ServiceNodesMap,
  logger: Logger = console,
): Promise<string[]> {
  if (resourceArnFromPolicy === "*") {
    // TODO: use actions to infer which resources are impacted by a wildcard
    // E.g. Actions: [s3:GetObject], Resources: [*]
    return [];
  }
  const resourceService = getServiceFromArn(
    resourceArnFromPolicy,
  )?.toLowerCase();
  if (resourceService == null) {
    logger.warn("Failed to parse service from resource arn");
    return [];
  }

  if (nodesMap[resourceService] == null) {
    logger.warn("Unsupported service found in role policy", resourceService);
    return [];
  }

  const isWildcardArn = resourceArnFromPolicy.includes("*");
  if (isWildcardArn) {
    return nodesMap[resourceService]
      .filter(minimatch.filter(resourceArnFromPolicy, { partial: true }))
      .filter((nodeId) => nodeId != null) as string[];
  }
  return nodesMap[resourceService].filter(
    (knownArn) => knownArn === resourceArnFromPolicy,
  );
}

export type EdgeResource = {
  label: string;
  node: string;
  /* eslint-disable @typescript-eslint/no-explicit-any */
  statement: any;
};

/**
 * Takes inline or attached policy statements and returns the edges
 * @param {PolicyStatement[]} policyStatements
 * @param {string[]} policyStatements.Resource
 * @returns {string[]}
 */
export async function generateEdgesForPolicyStatements(
  policyStatements: PolicyStatement[],
  nodesMap: ServiceNodesMap,
  logger: Logger = console,
): Promise<EdgeResource[]> {
  let resources: EdgeResource[] = [];
  for (const { label, statements } of policyStatements) {
    const mappedStatements = Array.isArray(statements)
      ? statements
      : [statements];
    for (const statement of mappedStatements) {
      const { Resource } = statement;
      const hasManyResources = Array.isArray(Resource);
      if (hasManyResources) {
        for (const resourceGlobs of Resource) {
          const resolvedResources = await resolveResourceGlob(
            resourceGlobs,
            nodesMap,
            logger,
          );
          const formattedResources = resolvedResources.map((node) => ({
            label,
            node,
            statement,
          }));
          resources = resources.concat(formattedResources);
        }
      } else {
        const matchedResources = await resolveResourceGlob(
          Resource,
          nodesMap,
          logger,
        );
        const formattedResources = matchedResources.map((node) => ({
          label,
          node,
          statement,
        }));
        resources = resources.concat(formattedResources);
      }
    }
  }
  return resources;
}

/**
 * @param {IAMStorage} iamStorage
 * @param {string} arn
 * @param {string} executor - the arn of the resource using this role
 * @param {GetGlobalStateForServiceAndFunction} getGlobalStateForServiceAndFunction
 * @returns {Object[]} list of edge objects
 */
export async function generateEdgesForRole(
  iamStorage: IAMStorage,
  arn: string,
  executor: string,
  nodesMap: ServiceNodesMap,
  logger: Logger = console,
): Promise<SelectedEdge[]> {
  const iamRole = iamStorage.getRole(arn);
  if (iamRole == null) {
    logger.warn("Unknown role arn given to generate edges");
    return [];
  }
  // Get role's policy statements
  const { inlineStatements, attachedStatements } =
    getStatementsForRole(iamRole);

  // Compute edges for inline policy statements
  const effectedResourcesForInlineStatements =
    await generateEdgesForPolicyStatements(inlineStatements, nodesMap, logger);

  // Compute edges for attached policy statements
  const effectedResourcesForAttachedStatements =
    await generateEdgesForPolicyStatements(
      attachedStatements,
      nodesMap,
      logger,
    );

  // Iterate over the computed edges and format them
  return effectedResourcesForInlineStatements
    .concat(effectedResourcesForAttachedStatements)
    .map(({ label, node, statement }) =>
      formatRoleEdge(executor, node, label, statement, arn),
    );
}
