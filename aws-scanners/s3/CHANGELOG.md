# @infrascan/aws-s3-scanner

## 0.9.2

### Patch Changes

- Updated dependencies [[`ef757bbbf5e39dec3063a292072768b40b7ea63b`](https://github.com/infrascan/infrascan/commit/ef757bbbf5e39dec3063a292072768b40b7ea63b)]:
  - @infrascan/core@0.9.0

## 0.9.1

### Patch Changes

- [#232](https://github.com/infrascan/infrascan/pull/232) [`8c38e79d584a565bf656496e694c605aaf13719d`](https://github.com/infrascan/infrascan/commit/8c38e79d584a565bf656496e694c605aaf13719d) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Page through every list call, so large accounts are scanned in full, and ask for bigger pages so scans make fewer calls.

  - DynamoDB `ListTables`, ECS `ListClusters`/`ListServices`/`ListTasks`, ELB `DescribeLoadBalancers`/`DescribeTargetGroups`/`DescribeListeners`/`DescribeRules`, Route 53 `ListHostedZonesByName`/`ListResourceRecordSets`, S3 `ListBuckets`, SNS `ListTopics`/`ListSubscriptionsByTopic` and SQS `ListQueues` now follow their pagination tokens instead of keeping only the first page.
  - Bigger pages: EC2 `DescribeNetworkInterfaces` and `DescribeNatGateways` (10 → 1,000), Auto Scaling (50 → 100), KMS `ListKeys` (100 → 1,000) and `ListAliases` (50 → 100), Step Functions `ListStateMachines` (100 → 1,000).
  - ECS: `ListServices` now pages 10 services at a time, as `DescribeServices` accepts no more than 10, and `DescribeServices`/`DescribeTasks` now pair each page's services and tasks with the right cluster, rather than misaligning them when a cluster had none.
  - Scanner configs can page on several request fields at once with `paginationToken.extra`, as Route 53 requires.

- Updated dependencies [[`3da47b26267f9dcf81f4b8394eac7075411520c1`](https://github.com/infrascan/infrascan/commit/3da47b26267f9dcf81f4b8394eac7075411520c1)]:
  - @infrascan/core@0.8.1

## 0.9.0

### Minor Changes

- [#230](https://github.com/infrascan/infrascan/pull/230) [`4c24deb5222947681838941f5f81a70280f3624e`](https://github.com/infrascan/infrascan/commit/4c24deb5222947681838941f5f81a70280f3624e) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Fix the adaptive retry rate limiter never engaging, which left large scans hammering throttled APIs. The SDK built its retry strategy with a stale `@smithy/util-retry` (3.x). Its rate limiter can't recognise the throttling errors today's AWS clients report, so it never slowed calls down. The SDK now passes each client retry settings (adaptive, 5 attempts, as before), and the client builds its own strategy with the retry code it ships with. `AWS_RETRY_MODE` and `AWS_MAX_ATTEMPTS` now take effect.

  **Breaking:** a scanner's `getClient` third parameter is now `retryConfig: ClientRetryConfig`. It takes either retry settings (`{ retryMode, maxAttempts }`) or a strategy object, as before. Clients pass it through the new `resolveClientRetryOptions` helper from `@infrascan/core`, which returns options to spread into the client's constructor. `performScan`'s `opts.retryStrategy` is now `opts.retryConfig` and takes either form. Upgrade the SDK and every scanner together: a scanner built before this would treat the SDK's settings object as a strategy.

### Patch Changes

- [#231](https://github.com/infrascan/infrascan/pull/231) [`24c45e31b0bff56ec604ad160d30dad222743b00`](https://github.com/infrascan/infrascan/commit/24c45e31b0bff56ec604ad160d30dad222743b00) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Stop dropping the rest of a paginated listing when one call is still throttled after the AWS SDK's retries. Scanners now wait and try the call again (after 2s, 5s, then 10s) before giving up, using the new `withThrottleRecovery` helper in `@infrascan/core`, and IAM role scans do the same. When paging still stops partway, the scan logs that the getter's results are incomplete, rather than silently recording only the pages it got.

- Updated dependencies [[`4c24deb5222947681838941f5f81a70280f3624e`](https://github.com/infrascan/infrascan/commit/4c24deb5222947681838941f5f81a70280f3624e), [`24c45e31b0bff56ec604ad160d30dad222743b00`](https://github.com/infrascan/infrascan/commit/24c45e31b0bff56ec604ad160d30dad222743b00)]:
  - @infrascan/core@0.8.0

## 0.8.0

### Minor Changes

- [#218](https://github.com/infrascan/infrascan/pull/218) [`3d5f6cd3285f0ed576937413adae98522f83831e`](https://github.com/infrascan/infrascan/commit/3d5f6cd3285f0ed576937413adae98522f83831e) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Capture more CloudFront and S3 configuration.

  CloudFront distributions now report their ID, enabled state, status, last modified time, staging flag, price class, IPv6 setting, aliases, geo restriction and custom error responses. Each origin now reports its origin access identity, origin access control, origin path, custom headers, connection attempts and timeout, Origin Shield, custom origin HTTP port and timeouts, and VPC origin. The scanner also calls `GetDistributionConfig` for the default root object, access logging and continuous deployment policy, and `ListTagsForResource` for tags.

  Origin access controls are scanned with `ListOriginAccessControls` and added as `cloudfront-origin-access-control` nodes. S3 origins behind a scanned OAC are drawn as distribution → OAC → bucket. CloudFront → S3 edges are now only drawn to buckets that were scanned.

  S3 buckets now report their bucket policy on `resource.policy`, from `GetBucketPolicy`. Buckets without a policy are left without one instead of logging an error.

  `ListDistributions` and `ListOriginAccessControls` now page through every result, rather than stopping at the first page.

## 0.7.0

### Minor Changes

- [#168](https://github.com/infrascan/infrascan/pull/168) [`eaa5e6477fca427c15641c4a4e2693e0ed171aa5`](https://github.com/infrascan/infrascan/commit/eaa5e6477fca427c15641c4a4e2693e0ed171aa5) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Scanners accept an optional `logger` (the new `Logger` type from `@infrascan/shared-types`), which defaults to `console`. Each getter takes it as a fourth argument and `getEdges` as a second. Errors caught while scanning are now logged with `logger.warn` (retryable and unretryable AWS errors) and `logger.error` (unexpected errors) instead of `console.log`, so with the default logger they go to stderr rather than stdout.

### Patch Changes

- Updated dependencies []:
  - @infrascan/core@0.7.0

## 0.6.0

### Minor Changes

- [#140](https://github.com/infrascan/infrascan/pull/140) [`165992be8b0f166577002c66d4079308b0bb236a`](https://github.com/infrascan/infrascan/commit/165992be8b0f166577002c66d4079308b0bb236a) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Upgrade @aws-sdk dependencies and standardize versions in pnpm catalog.

### Patch Changes

- [#138](https://github.com/infrascan/infrascan/pull/138) [`a0aa145035349b9a9a4e82013daedea3f7f45925`](https://github.com/infrascan/infrascan/commit/a0aa145035349b9a9a4e82013daedea3f7f45925) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Normalize timestamp fields in entity ETLs to a numeric millisecond epoch with `tryNormalizeDateEpoch`. With the `Serialized` lifecycle type now typing rehydrated state honestly (persisted `Date` fields are ISO strings at ETL time), these sites are updated to normalize at runtime rather than assume a live `Date` — a belt-and-suspenders pairing with the compile-time type, since TypeScript does not enforce types at runtime. This also fixes the graphing crash where `Date`-typed fields (e.g. ec2 launch template `CreateTime`, lambda `StartingPositionTimestamp`) had `toISOString()` called on what was actually a string. Timestamp node properties (`audit.createdAt`, dynamodb throughput/archive dates, lambda `startingPositionTimestamp`) are now numeric epochs; the sqs scanner already computed an epoch and now emits it as a number rather than a string.

- Updated dependencies [[`a0aa145035349b9a9a4e82013daedea3f7f45925`](https://github.com/infrascan/infrascan/commit/a0aa145035349b9a9a4e82013daedea3f7f45925), [`165992be8b0f166577002c66d4079308b0bb236a`](https://github.com/infrascan/infrascan/commit/165992be8b0f166577002c66d4079308b0bb236a)]:
  - @infrascan/core@0.7.0

## 0.5.1

### Patch Changes

- Updated dependencies [[`87e6cc3b6f3342902aeab7b3c6e1349865bd8be1`](https://github.com/infrascan/infrascan/commit/87e6cc3b6f3342902aeab7b3c6e1349865bd8be1)]:
  - @infrascan/core@0.6.0

## 0.5.0

### Minor Changes

- [#123](https://github.com/infrascan/infrascan/pull/123) [`d05dc6ffe36f6b219964407b63b002520cf89795`](https://github.com/infrascan/infrascan/commit/d05dc6ffe36f6b219964407b63b002520cf89795) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Introduce informational node support

## 0.4.3

### Patch Changes

- [#114](https://github.com/infrascan/infrascan/pull/114) [`4648f2607a679cd3aca85658c060e4831b07afe3`](https://github.com/infrascan/infrascan/commit/4648f2607a679cd3aca85658c060e4831b07afe3) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Move S3 from region scope into global account scope in graph output.

## 0.4.2

### Patch Changes

- [#107](https://github.com/infrascan/infrascan/pull/107) [`4530ad2554c3b44c4fec85dfe3b2da10440593f6`](https://github.com/infrascan/infrascan/commit/4530ad2554c3b44c4fec85dfe3b2da10440593f6) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Expose types of state produced from graph scans

## 0.4.1

### Patch Changes

- [#96](https://github.com/infrascan/infrascan/pull/96) [`1049c14ce1aa7bde7224a42c27d0e04dac418cbe`](https://github.com/infrascan/infrascan/commit/1049c14ce1aa7bde7224a42c27d0e04dac418cbe) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Add default parent value to $graph attribute for all scanners to correctly nest under region/account

## 0.4.0

### Minor Changes

- [#89](https://github.com/infrascan/infrascan/pull/89) [`913867b73a72791c79a69ebfec8bf94331654c1d`](https://github.com/infrascan/infrascan/commit/913867b73a72791c79a69ebfec8bf94331654c1d) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Migrate graph output to a standard schema for easier search/filter

### Patch Changes

- Updated dependencies [[`913867b73a72791c79a69ebfec8bf94331654c1d`](https://github.com/infrascan/infrascan/commit/913867b73a72791c79a69ebfec8bf94331654c1d)]:
  - @infrascan/core@0.5.0

## 0.3.2

### Patch Changes

- [#86](https://github.com/infrascan/infrascan/pull/86) [`d3110c2`](https://github.com/infrascan/infrascan/commit/d3110c2197be872ca72667aad552f33dead5271c) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Add debug logging to scanner modules. Debug logs can be enabled using the DEBUG environment variable. Service specific logs are namespaced under the service key.

- [#84](https://github.com/infrascan/infrascan/pull/84) [`437026c`](https://github.com/infrascan/infrascan/commit/437026cc278ec4b380bcaf3a7a675f3762ce3bea) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Bump aws client sdk versions to remove vulnerable dependency

- Updated dependencies [[`d3110c2`](https://github.com/infrascan/infrascan/commit/d3110c2197be872ca72667aad552f33dead5271c), [`437026c`](https://github.com/infrascan/infrascan/commit/437026cc278ec4b380bcaf3a7a675f3762ce3bea)]:
  - @infrascan/core@0.4.1

## 0.3.1

### Patch Changes

- Updated dependencies [[`e28a6d9`](https://github.com/infrascan/infrascan/commit/e28a6d91eb36fa83e9a40a667eb39a15b2a45ccb)]:
  - @infrascan/core@0.4.0

## 0.3.0

### Minor Changes

- [#77](https://github.com/infrascan/infrascan/pull/77) [`21d4ecf`](https://github.com/infrascan/infrascan/commit/21d4ecf4b7fec31f4ac7b2cc5857aa5d2b725075) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Migrate all packages to consume new graph model

### Patch Changes

- Updated dependencies [[`21d4ecf`](https://github.com/infrascan/infrascan/commit/21d4ecf4b7fec31f4ac7b2cc5857aa5d2b725075)]:
  - @infrascan/core@0.3.0

## 0.2.6

### Patch Changes

- Updated dependencies [[`647a680`](https://github.com/infrascan/infrascan/commit/647a680af9efc08107a6f315a0d0aedb630559ec)]:
  - @infrascan/core@0.2.3

## 0.2.5

### Patch Changes

- [#56](https://github.com/infrascan/infrascan/pull/56) [`4b6911d`](https://github.com/infrascan/infrascan/commit/4b6911d07cfc846389c30317becdf63e95768386) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Update to include support scanner level retry strategies

## 0.2.4

### Patch Changes

- [#52](https://github.com/infrascan/infrascan/pull/52) [`9a82eb5`](https://github.com/infrascan/infrascan/commit/9a82eb5033c64478a4bf379b4e0a6c42767c84e6) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Remove log line from error mapping middleware

## 0.2.3

### Patch Changes

- [#47](https://github.com/infrascan/infrascan/pull/47) [`74365b6`](https://github.com/infrascan/infrascan/commit/74365b6835af817e60a9a06aac94b782236fa8bf) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Add middleware to silence not found errors when scanning s3 bucket tag sets and website configs

## 0.2.2

### Patch Changes

- [#41](https://github.com/infrascan/infrascan/pull/41) [`c84fa87`](https://github.com/infrascan/infrascan/commit/c84fa87fa66fef97533ea597f431c8fe135cf1b2) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Update documentation and add missing keywords to package.json

- Updated dependencies [[`c84fa87`](https://github.com/infrascan/infrascan/commit/c84fa87fa66fef97533ea597f431c8fe135cf1b2)]:
  - @infrascan/core@0.2.2

## 0.2.1

### Patch Changes

- Updated dependencies [[`f7700f1`](https://github.com/infrascan/infrascan/commit/f7700f11568e413ba2ccefc990fc683bdfdeb01d)]:
  - @infrascan/core@0.2.1

## 0.2.0

### Minor Changes

- 7d71a0e: Restructure the project into per service scanner modules. Each module must be registered with the SDK for the service to be scanned and graphed.

  The initial implementation for Infrascan used a single config file which defined the scanning approach for every service, and their graph structure. It very quickly became difficult to debug, and reason about. The core logic was also completely untestable in any sane way.

  This release is a rewrite of the entire project. The SDK by default will do nothing. Each individual service's scanner has to be registered into an instance of the SDK for it to be scanned or graphed. This reduces the SDK complexity massively, as it only needs to step through the registered services and call into their APIs.

### Patch Changes

- Updated dependencies [7d71a0e]
  - @infrascan/core@0.2.0
