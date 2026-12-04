import type {
  ServiceModule,
  Provider,
  Connector,
  GraphPluginEvents,
  GraphPlugin,
  GraphSerializer,
  Logger,
  SelectedEdge,
} from "@infrascan/shared-types";
import { Graph, generateNodesFromEntity } from "@infrascan/core";
import { IAM } from "@aws-sdk/client-iam";
import type { RetryStrategy } from "@aws-sdk/types";
import { AdaptiveRetryStrategy } from "@smithy/util-retry";
import { IAMStorage, StoredRole, hydrateRoleStorage } from "./aws/helpers/iam";
import {
  addEdgeToGraphUnchecked,
  addNodeToGraphUnchecked,
  buildAccountNode,
  buildRegionNode,
  generateEdgesForRole,
} from "./graph";
import {
  whoami,
  getAllRegions,
  ScanMetadata,
  scanService,
  CredentialProviderFactory,
  ScanCredentialProvider,
  resolveCredentialsFromProvider,
  ScanProgressEvent,
  ScanProgressListener,
} from "./scan";

const AWS_DEFAULT_REGION = "us-east-1";

/* eslint-disable @typescript-eslint/no-explicit-any */
type ScannerRegistry = {
  [service: string]: ServiceModule<any, Provider>;
};

/**
 * Records graph node IDs under the specific service labels to make the latter stages of graph resolution easier
 */
export interface ServiceNodesMap {
  [key: string]: string[];
}

export default class Infrascan {
  private regionalScannerRegistry: ScannerRegistry;

  private globalScannerRegistry: ScannerRegistry;

  private pluginRegistry: {
    [E in GraphPluginEvents]: Omit<GraphPlugin<E>, "event">[];
  };

  constructor() {
    this.regionalScannerRegistry = {};
    this.globalScannerRegistry = {};
    this.pluginRegistry = {
      onAccountComplete: [],
      onGraphComplete: [],
      onRegionComplete: [],
      onServiceComplete: [],
    };
  }

  /* eslint-disable @typescript-eslint/no-explicit-any */
  registerScanner(scanner: ServiceModule<any, Provider>) {
    const targetRegistry = scanner.callPerRegion
      ? this.regionalScannerRegistry
      : this.globalScannerRegistry;
    if (targetRegistry[scanner.key] != null) {
      throw new Error(
        "Duplicate Scanner - this service scanner was already registered with the Infrascan SDK.",
      );
    }
    targetRegistry[scanner.key] = scanner;
  }

  /**
   * Register a plugin to be run during the lifecycle of the graph. Supported events are {@link GraphPluginEvents}.
   * Plugins registered for the same event will be run in order of registration.
   * @param plugin A plugin to be run on a specified lifecycle event within the graph.
   */
  registerPlugin<E extends GraphPluginEvents>(plugin: GraphPlugin<E>) {
    const { event, ...pluginDetails } = plugin;
    this.pluginRegistry[event].push(pluginDetails);
  }

  /**
   * Entrypoint for scanning an account. This is a long running async function.
   *
   * When the account scan is complete, the {@link ScanMetadata} will be returned.
   *
   * Example Code:
   * ```ts
   * import Infrascan from "@infrascan/sdk";
   * import Lambda from "@infrascan/aws-lambda-scanner";
   * import S3 from "@infrascan/aws-s3-scanner";
   * import SNS from "@infrascan/aws-sns-scanner";
   * import BuildFsConnector from "@infrascan/fs-connector";
   * import { fromIni } from "@aws-sdk/credential-providers";
   *
   * const credentials = fromIni({ profile: "dev" });
   *
   * const connector = BuildFsConnector();
   * const infrascan = new Infrascan();
   * infrascan.registerScanner(Lambda);
   * infrascan.registerScanner(S3);
   * infrascan.registerScanner(SNS);
   * infrascan.performScan(
   *  credentials,
   *  connector,
   * ).then(function (scanMetadata) {
   *  console.log("Scan Complete!", scanMetadata);
   * }).catch(function (err) {
   *  console.error("Failed to scan", err);
   * });
   * ```
   *
   * Pass `opts.onProgress` to be notified as each region and service is scanned (see {@link ScanProgressEvent}),
   * and `opts.logger` to receive the scan's log messages instead of `console`.
   *
   * Pass `opts.signal` to stop the scan early. The signal is checked between the steps of a scan: before each region,
   * each service, each of a service's getters and each IAM role lookup, so a step already running finishes first. Once aborted, the scan rejects with
   * the signal's reason (an `AbortError` unless another reason was given) and writes no further state: the IAM roles
   * gathered so far are not saved, and any state already written for the services which ran is left in place.
   */
  async performScan(
    credentialProvider: ScanCredentialProvider,
    connector: Connector,
    opts?: {
      regions?: string[];
      defaultRegion?: string | undefined;
      retryStrategy?: RetryStrategy;
      onProgress?: ScanProgressListener;
      logger?: Logger;
      signal?: AbortSignal;
    },
  ): Promise<ScanMetadata> {
    const signal = opts?.signal;
    signal?.throwIfAborted();
    const defaultRegion = opts?.defaultRegion ?? AWS_DEFAULT_REGION;
    const logger = opts?.logger ?? console;
    const emitProgress: ScanProgressListener = opts?.onProgress ?? (() => {});
    const credentials = await resolveCredentialsFromProvider(
      credentialProvider,
      defaultRegion,
    );

    signal?.throwIfAborted();
    const globalCaller = await whoami(credentials, defaultRegion);
    signal?.throwIfAborted();
    if (globalCaller?.Account == null) {
      throw new Error(
        "Failed to get caller identity. Please make sure that the credentials provided are correct.",
      );
    }

    const scanMetadata: ScanMetadata = {
      account: globalCaller.Account,
      regions: [],
      defaultRegion,
    };
    emitProgress({
      type: "account-start",
      account: scanMetadata.account,
      defaultRegion,
    });

    const iamClient = new IAM({
      credentials,
      region: defaultRegion,
      retryStrategy:
        opts?.retryStrategy ??
        new AdaptiveRetryStrategy(() => Promise.resolve(5)),
    });

    const iamStorage = new IAMStorage();

    const scanContext = {
      account: globalCaller.Account,
      region: defaultRegion,
    };

    // Take list of all global services to scan
    const globalServiceEntries = Object.entries(this.globalScannerRegistry);
    for (const [
      serviceIndex,
      [serviceName, serviceScanner],
    ] of globalServiceEntries.entries()) {
      logger.info(`Beginning global scan of ${serviceName}`);
      const globalProgress = {
        scope: "global",
        account: scanContext.account,
        region: defaultRegion,
        service: serviceScanner.service,
        serviceIndex,
        serviceCount: globalServiceEntries.length,
      } as const;
      signal?.throwIfAborted();
      emitProgress({ type: "service-start", ...globalProgress });
      await scanService(
        serviceScanner,
        credentials,
        connector,
        iamStorage,
        iamClient,
        scanContext,
        opts?.retryStrategy,
        logger,
        signal,
      );
      emitProgress({ type: "service-complete", ...globalProgress });
    }

    // Get all available regions for this account from the AWS API
    signal?.throwIfAborted();
    const regionsToScan = await getAllRegions(
      credentials,
      defaultRegion,
      opts?.regions,
    );
    emitProgress({
      type: "regions-resolved",
      account: scanContext.account,
      regions: regionsToScan,
    });
    const regionalServiceEntries = Object.entries(this.regionalScannerRegistry);
    for (const [regionIndex, region] of regionsToScan.entries()) {
      signal?.throwIfAborted();
      scanContext.region = region;
      const regionBoundCredentials = await resolveCredentialsFromProvider(
        credentialProvider,
        region,
      );

      logger.info(`Beginning scan of ${region}`);
      for (const [
        serviceIndex,
        [serviceName, serviceScanner],
      ] of regionalServiceEntries.entries()) {
        logger.info(`Beginning scan of ${serviceName} in ${region}`);
        const regionalProgress = {
          scope: "regional",
          account: scanContext.account,
          region,
          service: serviceScanner.service,
          serviceIndex,
          serviceCount: regionalServiceEntries.length,
          regionIndex,
          regionCount: regionsToScan.length,
        } as const;
        signal?.throwIfAborted();
        emitProgress({ type: "service-start", ...regionalProgress });
        await scanService(
          serviceScanner,
          regionBoundCredentials,
          connector,
          iamStorage,
          iamClient,
          scanContext,
          undefined,
          logger,
          signal,
        );
        emitProgress({ type: "service-complete", ...regionalProgress });
        logger.info(`Completed scan of ${serviceName} in ${region}`);
      }
      scanMetadata.regions.push(region);
      logger.info(`Completed scan of ${region}`);
    }

    signal?.throwIfAborted();
    await connector.onServiceScanCompleteCallback(
      scanContext.account,
      defaultRegion,
      "IAM",
      "roles",
      iamStorage.getAllRoles(),
    );

    logger.info(`Completed scan of ${scanContext.account}`);
    emitProgress({
      type: "account-complete",
      account: scanContext.account,
      regions: scanMetadata.regions,
    });
    return scanMetadata;
  }

  /**
   * Entrypoint function to convert one or more scans into an infrastructure graph.
   *
   * * Example Code:
   * ```ts
   * import Infrascan from "@infrascan/sdk";
   * import BuildFsConnector from "@infrascan/fs-connector";
   *
   * const connector = BuildFsConnector();
   * const infrascan = new Infrascan();
   * const scanMetadata = await infrascan.performScan({ ... });
   * infrascan.generateGraph(
   *  scanMetadata,
   *  connector,
   *  (graph) => graph.nodes()
   * ).then(function (graphData) {
   *  console.log("Graph Complete!", graphData);
   * }).catch(function (err) {
   *  console.error("Failed to create graph", err);
   * });
   * ```
   *
   * Pass `opts.logger` to receive log messages produced while building the graph instead of `console`.
   *
   * Pass `opts.signal` to stop building the graph early. The signal is checked between services, regions and accounts
   * and before serializing; once aborted, the call rejects with the signal's reason without serializing the graph.
   */
  async generateGraph<T>(
    scanMetadata: ScanMetadata | ScanMetadata[],
    connector: Connector,
    graphSerializer: GraphSerializer<T>,
    opts?: { logger?: Logger; signal?: AbortSignal },
  ): Promise<T> {
    const logger = opts?.logger ?? console;
    const signal = opts?.signal;
    signal?.throwIfAborted();
    const serviceNodeMap: ServiceNodesMap = {};
    const graph = Graph();

    const iamStorage = new IAMStorage();
    const iamState: StoredRole[] =
      await connector.getGlobalStateForServiceFunction("IAM", "roles");
    hydrateRoleStorage(iamStorage, iamState);

    const globalServiceEntries = Object.values(this.globalScannerRegistry);
    const regionalServiceEntries = Object.values(this.regionalScannerRegistry);

    const metadataList = Array.isArray(scanMetadata)
      ? scanMetadata
      : [scanMetadata];
    for (const { account, regions, defaultRegion } of metadataList) {
      signal?.throwIfAborted();
      const context = { account, region: defaultRegion };
      const accountNode = buildAccountNode(account);
      addNodeToGraphUnchecked(graph, accountNode, logger);

      for (const serviceScanner of globalServiceEntries) {
        signal?.throwIfAborted();
        const serviceNodeIds: string[] = [];
        logger.info(`Getting Nodes: ${serviceScanner.service}`);
        for (const graphableEntity of serviceScanner.entities ?? []) {
          const nodeProducer = generateNodesFromEntity(
            connector,
            context,
            graphableEntity,
          );
          for await (const node of nodeProducer) {
            addNodeToGraphUnchecked(graph, node, logger);
            serviceNodeIds.push(node.$graph.id);
            serviceNodeMap[
              serviceScanner.arnLabel ?? serviceScanner.service.toLowerCase()
            ] = serviceNodeIds;
          }
        }
        for (const { id, handler } of this.pluginRegistry.onServiceComplete) {
          logger.debug(`Running ${id} onServiceComplete`);
          await handler(graph, serviceScanner.service, context);
        }
      }

      for (const region of regions) {
        signal?.throwIfAborted();
        context.region = region;
        const regionalServiceNodeIds: string[] = [];
        const regionNode = buildRegionNode(account, region);
        addNodeToGraphUnchecked(graph, regionNode, logger);
        for (const regionalServiceScanner of regionalServiceEntries) {
          signal?.throwIfAborted();
          logger.info(`Getting Nodes: ${regionalServiceScanner.service}`);
          const regionalEntities = regionalServiceScanner.entities ?? [];
          for (const regionalServiceEntity of regionalEntities) {
            const nodeProducer = generateNodesFromEntity(
              connector,
              context,
              regionalServiceEntity,
            );
            for await (const node of nodeProducer) {
              addNodeToGraphUnchecked(graph, node, logger);
              regionalServiceNodeIds.push(node.$graph.id);
            }
          }

          const serviceLabel =
            regionalServiceScanner.arnLabel ??
            regionalServiceScanner.service.toLowerCase();

          if (serviceNodeMap[serviceLabel] == null) {
            serviceNodeMap[serviceLabel] = [];
          }
          serviceNodeMap[serviceLabel].push(...regionalServiceNodeIds);

          for (const { id, handler } of this.pluginRegistry.onServiceComplete) {
            logger.debug(`Running ${id} onServiceComplete`);
            await handler(graph, regionalServiceScanner.service, context);
          }
        }

        for (const { id, handler } of this.pluginRegistry.onRegionComplete) {
          logger.debug(`Running ${id} onRegionComplete`);
          await handler(graph, context);
        }
      }

      for (const { id, handler } of this.pluginRegistry.onAccountComplete) {
        logger.debug(`Running ${id} onAccountComplete`);
        await handler(graph, context);
      }
    }

    // Edges are generated independent of the scan context to allow for cross-region or cross-account linking
    const allServices = globalServiceEntries.concat(regionalServiceEntries);
    for (const scanner of allServices) {
      signal?.throwIfAborted();
      if (scanner.getEdges != null) {
        logger.info(`Getting Edges: ${scanner.service}`);
        const scannerEdges: SelectedEdge[] = await scanner.getEdges(
          connector,
          logger,
        );
        scannerEdges.forEach((edge) =>
          addEdgeToGraphUnchecked(graph, edge, logger),
        );
      }
    }

    // Generate edges based on IAM Permissions
    for (const scanner of allServices) {
      signal?.throwIfAborted();
      if (scanner.getIamRoles != null) {
        logger.info(`Getting Role Edges: ${scanner.service}`);
        const resolvedRoles = await scanner.getIamRoles(connector);
        for (const { roleArn, executor } of resolvedRoles) {
          const roleEdges: SelectedEdge[] = await generateEdgesForRole(
            iamStorage,
            roleArn,
            executor,
            serviceNodeMap,
            logger,
          );
          roleEdges.forEach((edge) =>
            addEdgeToGraphUnchecked(graph, edge, logger),
          );
        }
      }
    }

    for (const { id, handler } of this.pluginRegistry.onGraphComplete) {
      signal?.throwIfAborted();
      logger.debug(`Running ${id} onGraphComplete`);
      await handler(graph);
    }

    signal?.throwIfAborted();
    return graphSerializer(graph);
  }
}

export type { Logger } from "@infrascan/shared-types";
export type {
  ScanMetadata,
  CredentialProviderFactory,
  ScanCredentialProvider,
  ScanProgressEvent,
  ScanProgressListener,
};
