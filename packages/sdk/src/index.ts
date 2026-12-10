import type {
  ClientRetryConfig,
  ServiceModule,
  Provider,
  Connector,
  GraphPluginEvents,
  GraphPlugin,
  GraphSerializer,
  Logger,
  ScanMetadata,
  SelectedEdge,
} from "@infrascan/shared-types";
import {
  Graph,
  generateNodesFromEntity,
  resolveClientRetryOptions,
} from "@infrascan/core";
import { IAM } from "@aws-sdk/client-iam";
import type { AwsCredentialIdentityProvider } from "@aws-sdk/types";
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
  scanService,
  CredentialProviderFactory,
  ScanCredentialProvider,
  resolveCredentialsFromProvider,
  ScanProgressEvent,
  ScanProgressListener,
  resolveRetryConfig,
  runInStreams,
  DEFAULT_PARALLELISM,
  ScanParallelism,
} from "./scan";

const AWS_DEFAULT_REGION = "us-east-1";

// A service-start or service-complete event, without its type.
type WithoutType<E> = E extends unknown ? Omit<E, "type"> : never;
type ServiceProgress = WithoutType<
  Extract<ScanProgressEvent, { scope: unknown }>
>;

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
   * Pass `opts.parallelism` to scan several services at once, e.g. `{ service: 3 }` (see {@link ScanParallelism}).
   * Each stream scans one service at a time, in every region, so a slow service only holds up its own stream.
   * Services are scanned one at a time by default.
   *
   * Pass `opts.onProgress` to be notified as each region and service is scanned (see {@link ScanProgressEvent}),
   * and `opts.logger` to receive the scan's log messages instead of `console`.
   *
   * Each AWS client builds its own retry strategy, with adaptive retries and 5 attempts unless `AWS_RETRY_MODE` or
   * `AWS_MAX_ATTEMPTS` say otherwise. Pass `opts.retryConfig` to choose other settings ({@link AwsRetryConfig}), or a
   * strategy object to use for every client instead: it's shared across all services and regions, so build it with
   * the same `@smithy/core` version as the clients.
   */
  async performScan(
    credentialProvider: ScanCredentialProvider,
    connector: Connector,
    opts?: {
      regions?: string[];
      defaultRegion?: string | undefined;
      retryConfig?: ClientRetryConfig;
      parallelism?: ScanParallelism;
      onProgress?: ScanProgressListener;
      logger?: Logger;
    },
  ): Promise<ScanMetadata> {
    const defaultRegion = opts?.defaultRegion ?? AWS_DEFAULT_REGION;
    const logger = opts?.logger ?? console;
    const emitProgress: ScanProgressListener = opts?.onProgress ?? (() => {});
    const credentials = await resolveCredentialsFromProvider(
      credentialProvider,
      defaultRegion,
    );
    const retryConfig = opts?.retryConfig ?? resolveRetryConfig();
    const parallelism = opts?.parallelism ?? DEFAULT_PARALLELISM;

    const globalCaller = await whoami(credentials, defaultRegion, retryConfig);
    if (globalCaller?.Account == null) {
      throw new Error(
        "Failed to get caller identity. Please make sure that the credentials provided are correct.",
      );
    }

    const account = globalCaller.Account;
    emitProgress({ type: "account-start", account, defaultRegion });

    const iamClient = new IAM({
      credentials,
      region: defaultRegion,
      ...resolveClientRetryOptions(retryConfig),
    });

    const iamStorage = new IAMStorage();

    // Get all available regions for this account from the AWS API
    const regionsToScan = await getAllRegions(
      credentials,
      defaultRegion,
      opts?.regions,
      retryConfig,
    );
    emitProgress({ type: "regions-resolved", account, regions: regionsToScan });

    // Each region's credentials are resolved once, and shared by every service scanned in it.
    const regionCredentials = new Map<string, AwsCredentialIdentityProvider>();
    for (const region of regionsToScan) {
      regionCredentials.set(
        region,
        await resolveCredentialsFromProvider(credentialProvider, region),
      );
    }

    const scanOnce = async (
      serviceScanner: ServiceModule<any, Provider>,
      serviceCredentials: AwsCredentialIdentityProvider,
      progress: ServiceProgress,
    ) => {
      emitProgress({ type: "service-start", ...progress });
      await scanService(
        serviceScanner,
        serviceCredentials,
        connector,
        iamStorage,
        iamClient,
        { account, region: progress.region },
        retryConfig,
        logger,
      );
      emitProgress({ type: "service-complete", ...progress });
    };

    const globalServiceEntries = Object.entries(this.globalScannerRegistry);
    const globalScans = globalServiceEntries.map(
      ([serviceName, serviceScanner], serviceIndex) =>
        async () => {
          logger.info(`Beginning global scan of ${serviceName}`);
          await scanOnce(serviceScanner, credentials, {
            scope: "global",
            account,
            region: defaultRegion,
            service: serviceScanner.service,
            serviceIndex,
            serviceCount: globalServiceEntries.length,
          });
        },
    );

    const regionalServiceEntries = Object.entries(this.regionalScannerRegistry);
    const regionalScans = regionalServiceEntries.map(
      ([serviceName, serviceScanner], serviceIndex) =>
        async () => {
          for (const [regionIndex, region] of regionsToScan.entries()) {
            logger.info(`Beginning scan of ${serviceName} in ${region}`);
            await scanOnce(
              serviceScanner,
              regionCredentials.get(region) as AwsCredentialIdentityProvider,
              {
                scope: "regional",
                account,
                region,
                service: serviceScanner.service,
                serviceIndex,
                serviceCount: regionalServiceEntries.length,
                regionIndex,
                regionCount: regionsToScan.length,
              },
            );
            logger.info(`Completed scan of ${serviceName} in ${region}`);
          }
        },
    );

    // Each service is scanned start to finish by one stream, so a slow service only holds up its own stream.
    await runInStreams(
      [...globalScans, ...regionalScans],
      parallelism.service,
      (scan) => scan(),
    );

    await connector.onServiceScanCompleteCallback(
      account,
      defaultRegion,
      "IAM",
      "roles",
      iamStorage.getAllRoles(),
    );

    logger.info(`Completed scan of ${account}`);
    emitProgress({ type: "account-complete", account, regions: regionsToScan });
    return { account, regions: regionsToScan, defaultRegion };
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
   */
  async generateGraph<T>(
    scanMetadata: ScanMetadata | ScanMetadata[],
    connector: Connector,
    graphSerializer: GraphSerializer<T>,
    opts?: { logger?: Logger },
  ): Promise<T> {
    const logger = opts?.logger ?? console;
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
      const context = { account, region: defaultRegion };
      const accountNode = buildAccountNode(account);
      addNodeToGraphUnchecked(graph, accountNode, logger);

      for (const serviceScanner of globalServiceEntries) {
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
        context.region = region;
        const regionalServiceNodeIds: string[] = [];
        const regionNode = buildRegionNode(account, region);
        addNodeToGraphUnchecked(graph, regionNode, logger);
        for (const regionalServiceScanner of regionalServiceEntries) {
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
      logger.debug(`Running ${id} onGraphComplete`);
      await handler(graph);
    }

    return graphSerializer(graph);
  }
}

export type {
  AwsRetryConfig,
  ClientRetryConfig,
  Logger,
} from "@infrascan/shared-types";
export type {
  ScanMetadata,
  CredentialProviderFactory,
  ScanCredentialProvider,
  ScanParallelism,
  ScanProgressEvent,
  ScanProgressListener,
};
export { DEFAULT_PARALLELISM };
