# @infrascan/core

## 0.9.0

### Minor Changes

- [#258](https://github.com/infrascan/infrascan/pull/258) [`ef757bbbf5e39dec3063a292072768b40b7ea63b`](https://github.com/infrascan/infrascan/commit/ef757bbbf5e39dec3063a292072768b40b7ea63b) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Add a `cloneNodes` option to `Graph`. `Graph({ cloneNodes: false })` builds a graph whose nodes are shallow copies of the nodes given to `addNode`, sharing their components rather than deep cloning each one. Use it to build a graph over a large input that is only read, where cloning every node costs more than the work done on the graph: neither the input nor the graph's nodes may then be changed in place. The default is unchanged: `Graph()` still clones.

## 0.8.1

### Patch Changes

- [#239](https://github.com/infrascan/infrascan/pull/239) [`3da47b26267f9dcf81f4b8394eac7075411520c1`](https://github.com/infrascan/infrascan/commit/3da47b26267f9dcf81f4b8394eac7075411520c1) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Fix several node reducer bugs.

  - Collapsing nodes without a parent no longer throws. Their collapsed node is named after the rule id alone.
  - A rule whose matches all have children no longer throws.
  - Overlapping rules for the same service no longer throw: the first rule collapses the nodes they share.
  - Regex rules with the `g` or `y` flag no longer skip every other node.
  - Collapsed edges keep their metadata, such as IAM role and statement, and their name. Edges between two collapsed nodes are dropped instead of becoming self-loops.
  - A rule that matches a single node under a parent leaves it alone, instead of replacing it with a placeholder.

  `Graph.removeNode` in `@infrascan/core` now also removes the node from its parent's `children`.

## 0.8.0

### Minor Changes

- [#230](https://github.com/infrascan/infrascan/pull/230) [`4c24deb5222947681838941f5f81a70280f3624e`](https://github.com/infrascan/infrascan/commit/4c24deb5222947681838941f5f81a70280f3624e) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Fix the adaptive retry rate limiter never engaging, which left large scans hammering throttled APIs. The SDK built its retry strategy with a stale `@smithy/util-retry` (3.x). Its rate limiter can't recognise the throttling errors today's AWS clients report, so it never slowed calls down. The SDK now passes each client retry settings (adaptive, 5 attempts, as before), and the client builds its own strategy with the retry code it ships with. `AWS_RETRY_MODE` and `AWS_MAX_ATTEMPTS` now take effect.

  **Breaking:** a scanner's `getClient` third parameter is now `retryConfig: ClientRetryConfig`. It takes either retry settings (`{ retryMode, maxAttempts }`) or a strategy object, as before. Clients pass it through the new `resolveClientRetryOptions` helper from `@infrascan/core`, which returns options to spread into the client's constructor. `performScan`'s `opts.retryStrategy` is now `opts.retryConfig` and takes either form. Upgrade the SDK and every scanner together: a scanner built before this would treat the SDK's settings object as a strategy.

### Patch Changes

- [#231](https://github.com/infrascan/infrascan/pull/231) [`24c45e31b0bff56ec604ad160d30dad222743b00`](https://github.com/infrascan/infrascan/commit/24c45e31b0bff56ec604ad160d30dad222743b00) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Stop dropping the rest of a paginated listing when one call is still throttled after the AWS SDK's retries. Scanners now wait and try the call again (after 2s, 5s, then 10s) before giving up, using the new `withThrottleRecovery` helper in `@infrascan/core`, and IAM role scans do the same. When paging still stops partway, the scan logs that the getter's results are incomplete, rather than silently recording only the pages it got.

## 0.7.0

### Minor Changes

- [#138](https://github.com/infrascan/infrascan/pull/138) [`a0aa145035349b9a9a4e82013daedea3f7f45925`](https://github.com/infrascan/infrascan/commit/a0aa145035349b9a9a4e82013daedea3f7f45925) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Make `tryNormalizeDateEpoch`/`tryNormalizeDateString` robust to seconds-precision epochs. `new Date(number)` always assumes milliseconds, so a seconds value like `1700000000` would resolve to 1970; such values are now detected by magnitude and scaled to milliseconds. Purely numeric strings (e.g. `"1700000000"`), which `new Date` cannot parse, are now also accepted as epochs, while formatted date strings — including bare years like `"2024"` — continue to parse as calendar dates. The returned epoch is therefore always valid relative to the Unix epoch in milliseconds.

- [#140](https://github.com/infrascan/infrascan/pull/140) [`165992be8b0f166577002c66d4079308b0bb236a`](https://github.com/infrascan/infrascan/commit/165992be8b0f166577002c66d4079308b0bb236a) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Upgrade @aws-sdk dependencies and standardize versions in pnpm catalog.

## 0.6.0

### Minor Changes

- [#136](https://github.com/infrascan/infrascan/pull/136) [`87e6cc3b6f3342902aeab7b3c6e1349865bd8be1`](https://github.com/infrascan/infrascan/commit/87e6cc3b6f3342902aeab7b3c6e1349865bd8be1) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Add `tryNormalizeDateString` and `tryNormalizeDateEpoch`, utilities for normalizing an unknown value into an ISO 8601 date string or a numeric millisecond epoch respectively. Both accept `Date` instances, numbers, and strings, and return `null` for any value that cannot be parsed into a valid date.

## 0.5.0

### Minor Changes

- [#89](https://github.com/infrascan/infrascan/pull/89) [`913867b73a72791c79a69ebfec8bf94331654c1d`](https://github.com/infrascan/infrascan/commit/913867b73a72791c79a69ebfec8bf94331654c1d) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Migrate graph output to a standard schema for easier search/filter

## 0.4.1

### Patch Changes

- [#86](https://github.com/infrascan/infrascan/pull/86) [`d3110c2`](https://github.com/infrascan/infrascan/commit/d3110c2197be872ca72667aad552f33dead5271c) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Bug fixes: correctly invoke on graph complete plugins in sdk, correct Node structure in core and populate additional context in reducer plugin.

- [#84](https://github.com/infrascan/infrascan/pull/84) [`437026c`](https://github.com/infrascan/infrascan/commit/437026cc278ec4b380bcaf3a7a675f3762ce3bea) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Bump aws client sdk versions to remove vulnerable dependency

## 0.4.0

### Minor Changes

- [#82](https://github.com/infrascan/infrascan/pull/82) [`e28a6d9`](https://github.com/infrascan/infrascan/commit/e28a6d91eb36fa83e9a40a667eb39a15b2a45ccb) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Introduce new readable/writable interface for @infrascan/core graph interface to make types nicer to work with. Previously, the graph returned union types to bridge the Graph's internal model of the state with its exposed API for adding children/parents/edges. This resulted in a lot of properties with signatures like `parent?: Node | string`.

  This has been updated to wrap the Node and Edge types in `Readable` and `Writable` types based on the context they're being used in. This is inspired by the Kysely `Selectable`/`Insertable` pattern. When a Node is `Readable` its edges, parent and children will resolve to other Node objects. When `Writable`, all other Nodes are expected to be referenced using a string type containing their ID.

  Introduce @infrascan/node-reducer-plugin which reduces graph complexity for dynamicially provisioned infrastructure.

## 0.3.0

### Minor Changes

- [#77](https://github.com/infrascan/infrascan/pull/77) [`21d4ecf`](https://github.com/infrascan/infrascan/commit/21d4ecf4b7fec31f4ac7b2cc5857aa5d2b725075) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Add in-memory graph model to decouple the infrascan packages from a single graphing library, and to make graph manipulation easier

## 0.2.3

### Patch Changes

- [#69](https://github.com/infrascan/infrascan/pull/69) [`647a680`](https://github.com/infrascan/infrascan/commit/647a680af9efc08107a6f315a0d0aedb630559ec) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Add account prefix to region nodes to avoid cross account conflicts. Use common API for formatting nodes in EC2 to prevent orphaned VPC nodes.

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
