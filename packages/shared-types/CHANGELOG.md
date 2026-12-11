# @infrascan/shared-types

## 0.13.1

### Patch Changes

- [#232](https://github.com/infrascan/infrascan/pull/232) [`8c38e79d584a565bf656496e694c605aaf13719d`](https://github.com/infrascan/infrascan/commit/8c38e79d584a565bf656496e694c605aaf13719d) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Page through every list call, so large accounts are scanned in full, and ask for bigger pages so scans make fewer calls.

  - DynamoDB `ListTables`, ECS `ListClusters`/`ListServices`/`ListTasks`, ELB `DescribeLoadBalancers`/`DescribeTargetGroups`/`DescribeListeners`/`DescribeRules`, Route 53 `ListHostedZonesByName`/`ListResourceRecordSets`, S3 `ListBuckets`, SNS `ListTopics`/`ListSubscriptionsByTopic` and SQS `ListQueues` now follow their pagination tokens instead of keeping only the first page.
  - Bigger pages: EC2 `DescribeNetworkInterfaces` and `DescribeNatGateways` (10 → 1,000), Auto Scaling (50 → 100), KMS `ListKeys` (100 → 1,000) and `ListAliases` (50 → 100), Step Functions `ListStateMachines` (100 → 1,000).
  - ECS: `ListServices` now pages 10 services at a time, as `DescribeServices` accepts no more than 10, and `DescribeServices`/`DescribeTasks` now pair each page's services and tasks with the right cluster, rather than misaligning them when a cluster had none.
  - Scanner configs can page on several request fields at once with `paginationToken.extra`, as Route 53 requires.

## 0.13.0

### Minor Changes

- [#230](https://github.com/infrascan/infrascan/pull/230) [`4c24deb5222947681838941f5f81a70280f3624e`](https://github.com/infrascan/infrascan/commit/4c24deb5222947681838941f5f81a70280f3624e) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Fix the adaptive retry rate limiter never engaging, which left large scans hammering throttled APIs. The SDK built its retry strategy with a stale `@smithy/util-retry` (3.x). Its rate limiter can't recognise the throttling errors today's AWS clients report, so it never slowed calls down. The SDK now passes each client retry settings (adaptive, 5 attempts, as before), and the client builds its own strategy with the retry code it ships with. `AWS_RETRY_MODE` and `AWS_MAX_ATTEMPTS` now take effect.

  **Breaking:** a scanner's `getClient` third parameter is now `retryConfig: ClientRetryConfig`. It takes either retry settings (`{ retryMode, maxAttempts }`) or a strategy object, as before. Clients pass it through the new `resolveClientRetryOptions` helper from `@infrascan/core`, which returns options to spread into the client's constructor. `performScan`'s `opts.retryStrategy` is now `opts.retryConfig` and takes either form. Upgrade the SDK and every scanner together: a scanner built before this would treat the SDK's settings object as a strategy.

## 0.12.1

### Patch Changes

- [#218](https://github.com/infrascan/infrascan/pull/218) [`3d5f6cd3285f0ed576937413adae98522f83831e`](https://github.com/infrascan/infrascan/commit/3d5f6cd3285f0ed576937413adae98522f83831e) Thanks [@lfarrel6](https://github.com/lfarrel6)! - A getter's `paginationToken.response` can now be a dotted path, for services that nest the next-page token in the response (e.g. CloudFront's `DistributionList.NextMarker`).

## 0.12.0

### Minor Changes

- [#212](https://github.com/infrascan/infrascan/pull/212) [`732bf87e47f8ea5359d2c872521922cf5cfc100e`](https://github.com/infrascan/infrascan/commit/732bf87e47f8ea5359d2c872521922cf5cfc100e) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Serve graphs from a swappable `GraphStore` of immutable snapshots instead of one graph fixed at startup. `createInfrascanMcpServer` now takes a `GraphStore` (`list()` of `GraphRef` manifests, `get(id)` of an informational graph), asks it on every call and caches each snapshot's state by id. A new `list_graphs` tool lists each snapshot's id, environment, scan times and the accounts and regions scanned, and every query tool takes an optional `graph` argument naming the snapshot to read. Without one, a tool reads the only snapshot, or returns an error listing the ids when there are several.

  `infrascan mcp --input` serves its graph file as a store holding one snapshot, with an id made from the file's modification time, so a new scan written to the same path is served without restarting the server.

  `ScanMetadata` moves to `@infrascan/shared-types`; `@infrascan/sdk` still exports it.

  **Breaking (`@infrascan/mcp-tools`):** `createInfrascanMcpServer(state)` becomes `createInfrascanMcpServer(store)`, and `registerTools(server, state)` becomes `registerTools(server, resolveState)`: build the resolver for a store with `createStateResolver(store)`, and register `list_graphs` with `registerListGraphs(server, store)`. `buildServerInstructions(state)` is replaced by the fixed `SERVER_INSTRUCTIONS`, which no longer list accounts and regions: models get them from `list_graphs`.

## 0.11.0

### Minor Changes

- [#182](https://github.com/infrascan/infrascan/pull/182) [`9d4b67c202f3d9521592a7a9c6d7b9860a1632dc`](https://github.com/infrascan/infrascan/commit/9d4b67c202f3d9521592a7a9c6d7b9860a1632dc) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Add a shared `tls` component to `BaseState` describing the endpoints a resource exposes and the TLS policy, protocols, cipher suites (in server preference order) and certificates applied to each.

## 0.10.0

### Minor Changes

- [#168](https://github.com/infrascan/infrascan/pull/168) [`eaa5e6477fca427c15641c4a4e2693e0ed171aa5`](https://github.com/infrascan/infrascan/commit/eaa5e6477fca427c15641c4a4e2693e0ed171aa5) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Scanners accept an optional `logger` (the new `Logger` type from `@infrascan/shared-types`), which defaults to `console`. Each getter takes it as a fourth argument and `getEdges` as a second. Errors caught while scanning are now logged with `logger.warn` (retryable and unretryable AWS errors) and `logger.error` (unexpected errors) instead of `console.log`, so with the default logger they go to stderr rather than stdout.

## 0.9.0

### Minor Changes

- [#138](https://github.com/infrascan/infrascan/pull/138) [`a0aa145035349b9a9a4e82013daedea3f7f45925`](https://github.com/infrascan/infrascan/commit/a0aa145035349b9a9a4e82013daedea3f7f45925) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Add a `Serialized<T>` lifecycle type that models the JSON persistence round-trip scanner state undergoes, collapsing `Date` fields to the ISO `string` they deserialize as. It is applied at the entity boundary (`getState`, `translate`, and `components`), so entity ETLs see timestamp fields with their true post-rehydration type. This turns the class of "`someDate?.toISOString()` on a value that is actually a string" runtime crashes into compile errors.

  `Audit.createdAt` is now typed `number | null` (previously `string | Date`) to match the numeric millisecond epoch the ETLs now produce.

  Note for scanner authors: this makes the compiler flag every ETL site that treats a persisted `Date` field as a live `Date`. Those sites should be updated to normalize the value (e.g. via the `tryNormalizeDateString`/`tryNormalizeDateEpoch` helpers in `@infrascan/core`).

- [#140](https://github.com/infrascan/infrascan/pull/140) [`165992be8b0f166577002c66d4079308b0bb236a`](https://github.com/infrascan/infrascan/commit/165992be8b0f166577002c66d4079308b0bb236a) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Upgrade @aws-sdk dependencies and standardize versions in pnpm catalog.

## 0.8.0

### Minor Changes

- [#127](https://github.com/infrascan/infrascan/pull/127) [`dd08208963705f2211ea1db16983bb4034ee5446`](https://github.com/infrascan/infrascan/commit/dd08208963705f2211ea1db16983bb4034ee5446) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Introduce launch templates into EC2 scans, extend audit component to include version numbers

## 0.7.0

### Minor Changes

- [#123](https://github.com/infrascan/infrascan/pull/123) [`d05dc6ffe36f6b219964407b63b002520cf89795`](https://github.com/infrascan/infrascan/commit/d05dc6ffe36f6b219964407b63b002520cf89795) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Introduce informational node support

## 0.6.2

### Patch Changes

- [#110](https://github.com/infrascan/infrascan/pull/110) [`6238e6eb0cd1299607dd788ab385215a1aee3c39`](https://github.com/infrascan/infrascan/commit/6238e6eb0cd1299607dd788ab385215a1aee3c39) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Improve typescript interfaces — correct api for s3 connector to better adhere to interface, tidy up type imports for shared types lib

## 0.6.1

### Patch Changes

- [#101](https://github.com/infrascan/infrascan/pull/101) [`316320a39bfd64a9feab735d83c054031abf2cf0`](https://github.com/infrascan/infrascan/commit/316320a39bfd64a9feab735d83c054031abf2cf0) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Update ECS Task scans to more appropriately label the task nodes, and correct their parent assignment. This release also captures context from the ECS task's attached network interface.

## 0.6.0

### Minor Changes

- [#89](https://github.com/infrascan/infrascan/pull/89) [`913867b73a72791c79a69ebfec8bf94331654c1d`](https://github.com/infrascan/infrascan/commit/913867b73a72791c79a69ebfec8bf94331654c1d) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Migrate graph output to a standard schema for easier search/filter

## 0.5.1

### Patch Changes

- [#84](https://github.com/infrascan/infrascan/pull/84) [`437026c`](https://github.com/infrascan/infrascan/commit/437026cc278ec4b380bcaf3a7a675f3762ce3bea) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Bump aws client sdk versions to remove vulnerable dependency

## 0.5.0

### Minor Changes

- [#82](https://github.com/infrascan/infrascan/pull/82) [`e28a6d9`](https://github.com/infrascan/infrascan/commit/e28a6d91eb36fa83e9a40a667eb39a15b2a45ccb) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Introduce new readable/writable interface for @infrascan/core graph interface to make types nicer to work with. Previously, the graph returned union types to bridge the Graph's internal model of the state with its exposed API for adding children/parents/edges. This resulted in a lot of properties with signatures like `parent?: Node | string`.

  This has been updated to wrap the Node and Edge types in `Readable` and `Writable` types based on the context they're being used in. This is inspired by the Kysely `Selectable`/`Insertable` pattern. When a Node is `Readable` its edges, parent and children will resolve to other Node objects. When `Writable`, all other Nodes are expected to be referenced using a string type containing their ID.

  Introduce @infrascan/node-reducer-plugin which reduces graph complexity for dynamicially provisioned infrastructure.

## 0.4.0

### Minor Changes

- [#77](https://github.com/infrascan/infrascan/pull/77) [`21d4ecf`](https://github.com/infrascan/infrascan/commit/21d4ecf4b7fec31f4ac7b2cc5857aa5d2b725075) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Add in-memory graph model to decouple the infrascan packages from a single graphing library, and to make graph manipulation easier

## 0.3.0

### Minor Changes

- [#75](https://github.com/infrascan/infrascan/pull/75) [`4634235`](https://github.com/infrascan/infrascan/commit/4634235d61bd6bd817c6fb9e62add778218b69b6) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Add graph model interface to shared types package

## 0.2.4

### Patch Changes

- [#56](https://github.com/infrascan/infrascan/pull/56) [`4b6911d`](https://github.com/infrascan/infrascan/commit/4b6911d07cfc846389c30317becdf63e95768386) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Update to include support scanner level retry strategies

## 0.2.3

### Patch Changes

- [#49](https://github.com/infrascan/infrascan/pull/49) [`c70ad53`](https://github.com/infrascan/infrascan/commit/c70ad53f573a5cf5f600d3f9866f36b3ec6239a0) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Update ECS Scanner to filter out empty lists when pulling parameters.

  Remove unused key in shared-types scanner definitions.

## 0.2.2

### Patch Changes

- [#41](https://github.com/infrascan/infrascan/pull/41) [`c84fa87`](https://github.com/infrascan/infrascan/commit/c84fa87fa66fef97533ea597f431c8fe135cf1b2) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Update documentation and add missing keywords to package.json

## 0.2.1

### Patch Changes

- [#36](https://github.com/infrascan/infrascan/pull/36) [`f7700f1`](https://github.com/infrascan/infrascan/commit/f7700f11568e413ba2ccefc990fc683bdfdeb01d) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Simplify shared-types package - remove unneeded aws client dependencies. Patch downstream packages.

## 0.2.0

### Minor Changes

- 7d71a0e: Restructure the project into per service scanner modules. Each module must be registered with the SDK for the service to be scanned and graphed.

  The initial implementation for Infrascan used a single config file which defined the scanning approach for every service, and their graph structure. It very quickly became difficult to debug, and reason about. The core logic was also completely untestable in any sane way.

  This release is a rewrite of the entire project. The SDK by default will do nothing. Each individual service's scanner has to be registered into an instance of the SDK for it to be scanned or graphed. This reduces the SDK complexity massively, as it only needs to step through the registered services and call into their APIs.
