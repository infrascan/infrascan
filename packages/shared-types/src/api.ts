import type {
  AwsCredentialIdentityProvider,
  RetryStrategy,
  RetryStrategyV2,
} from "@aws-sdk/types";

import type { SelectedEdge, SelectedNode } from "./graph";
import type { BaseEdgeResolver } from "./config";
import type { TranslatedEntity, BaseState } from "./scan";

/**
 * Callback to store state from a specific function call
 *
 * This is callback is invoked after every full scan of a service endpoint.
 */
export type ServiceScanCompleteCallbackFn = (
  /**
   * The AWS account being scanned
   */
  account: string,
  /**
   * The region being scanned
   */
  region: string,
  /**
   * The service being scanned
   */
  service: string,
  /**
   * The specific function called during scanning
   */
  functionName: string,
  /* eslint-disable @typescript-eslint/no-explicit-any */
  /**
   * The state retrieved from the function call
   */
  functionState: any,
) => Promise<void>;

/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Callback to load scan state from a specific service call.
 *
 * This is used by the scan function pull back parameters for future function calls
 * A common pattern is to have resources listed, and then described.
 */
export type ResolveStateForServiceFunction = (
  /**
   * The AWS account that was scanned
   */
  account: string,
  /**
   * The scanned region
   */
  region: string,
  /**
   * The scanned service e.g. Lambda
   */
  service: string,
  /**
   * The specific function called during the scan e.g. GetFunction
   */
  functionName: string,
) => Promise<any>;

/* eslint-disable @typescript-eslint/no-explicit-any */
export type GetGlobalStateForServiceFunction = (
  service: string,
  functionName: string,
) => Promise<any>;

export interface Connector {
  onServiceScanCompleteCallback: ServiceScanCompleteCallbackFn;
  resolveStateForServiceFunction: ResolveStateForServiceFunction;
  getGlobalStateForServiceFunction: GetGlobalStateForServiceFunction;
}

/**
 * Retry settings for the AWS SDK clients a scanner builds. Each client builds its own retry strategy from these,
 * using the retry code bundled with that client. Unset fields fall back to the client's own resolution:
 * `AWS_RETRY_MODE` / `AWS_MAX_ATTEMPTS`, then the shared config file, then the SDK defaults.
 */
export interface AwsRetryConfig {
  retryMode?: "standard" | "adaptive";
  maxAttempts?: number;
}

/**
 * How a scanner's client retries: either settings the client builds its own strategy from ({@link AwsRetryConfig}),
 * or a ready-made strategy object, which the client uses as is. A strategy object must come from the same
 * `@smithy/core` version as the clients, or it may misread their errors.
 */
export type ClientRetryConfig = AwsRetryConfig | AwsRetryStrategy;

/** A ready-made AWS SDK retry strategy object. */
export type AwsRetryStrategy = RetryStrategy | RetryStrategyV2;

/**
 * Builds the client a scanner's getters call. Pass `retryConfig` to the client through `resolveClientRetryOptions`
 * from `@infrascan/core`, which tells the two forms apart.
 */
type ClientBuilder<T, P extends Provider> = (
  credentials: AwsCredentialIdentityProvider,
  context: ProviderContextMap[P],
  retryConfig?: ClientRetryConfig,
) => T;

/**
 * Receives the messages logged while scanning and graphing. The global `console` satisfies this interface,
 * and is used when no logger is given.
 */
export interface Logger {
  debug(...args: unknown[]): void;
  info(...args: unknown[]): void;
  warn(...args: unknown[]): void;
  error(...args: unknown[]): void;
}

type GetterFn<T, P extends Provider> = (
  client: T,
  stateConnector: Connector,
  context: ProviderContextMap[P],
  logger?: Logger,
) => Promise<void>;

type GetNodeFn<T extends Provider> = (
  stateConnector: Connector,
  context: ProviderContextMap[T],
) => Promise<SelectedNode[]>;

type GetEdgeFn = (
  stateConnector: Connector,
  logger?: Logger,
) => Promise<SelectedEdge[]>;

export type Provider = "aws";

export type AwsContext = {
  account: string;
  region: string;
  partition?: string;
};

type ProviderContextMap = {
  aws: AwsContext;
};

export type ProviderContext<T extends Provider> = {
  provider: T;
  context: ProviderContextMap[T];
};

export type EntityRoleData = {
  roleArn: string;
  executor: string;
};
type GetIamRoleFn = (stateConnector: Connector) => Promise<EntityRoleData[]>;

export interface ServiceModule<
  T,
  P extends Provider,
  E extends TranslatedEntity<BaseState, any, any> = TranslatedEntity<
    BaseState,
    any,
    any
  >,
> {
  provider: P;
  service: string;
  arnLabel?: string;
  key: string;
  getClient: ClientBuilder<T, P>;
  callPerRegion: boolean;
  getters: GetterFn<T, P>[];
  getNodes?: GetNodeFn<P>;
  edges?: BaseEdgeResolver[];
  getEdges?: GetEdgeFn;
  getIamRoles?: GetIamRoleFn;
  entities?: E[];
}
