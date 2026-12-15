# @infrascan/aws-route53-scanner

## 0.11.2

### Patch Changes

- Updated dependencies [[`ef757bbbf5e39dec3063a292072768b40b7ea63b`](https://github.com/infrascan/infrascan/commit/ef757bbbf5e39dec3063a292072768b40b7ea63b)]:
  - @infrascan/core@0.9.0

## 0.11.1

### Patch Changes

- [#232](https://github.com/infrascan/infrascan/pull/232) [`8c38e79d584a565bf656496e694c605aaf13719d`](https://github.com/infrascan/infrascan/commit/8c38e79d584a565bf656496e694c605aaf13719d) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Page through every list call, so large accounts are scanned in full, and ask for bigger pages so scans make fewer calls.

  - DynamoDB `ListTables`, ECS `ListClusters`/`ListServices`/`ListTasks`, ELB `DescribeLoadBalancers`/`DescribeTargetGroups`/`DescribeListeners`/`DescribeRules`, Route 53 `ListHostedZonesByName`/`ListResourceRecordSets`, S3 `ListBuckets`, SNS `ListTopics`/`ListSubscriptionsByTopic` and SQS `ListQueues` now follow their pagination tokens instead of keeping only the first page.
  - Bigger pages: EC2 `DescribeNetworkInterfaces` and `DescribeNatGateways` (10 → 1,000), Auto Scaling (50 → 100), KMS `ListKeys` (100 → 1,000) and `ListAliases` (50 → 100), Step Functions `ListStateMachines` (100 → 1,000).
  - ECS: `ListServices` now pages 10 services at a time, as `DescribeServices` accepts no more than 10, and `DescribeServices`/`DescribeTasks` now pair each page's services and tasks with the right cluster, rather than misaligning them when a cluster had none.
  - Scanner configs can page on several request fields at once with `paginationToken.extra`, as Route 53 requires.

- Updated dependencies [[`3da47b26267f9dcf81f4b8394eac7075411520c1`](https://github.com/infrascan/infrascan/commit/3da47b26267f9dcf81f4b8394eac7075411520c1)]:
  - @infrascan/core@0.8.1

## 0.11.0

### Minor Changes

- [#237](https://github.com/infrascan/infrascan/pull/237) [`c7a9b9f06699522043ca92cae35a20a3bdbff2ee`](https://github.com/infrascan/infrascan/commit/c7a9b9f06699522043ca92cae35a20a3bdbff2ee) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Track which VPCs each Route 53 private hosted zone is associated with.

  The scanner now calls `GetHostedZone` for each private hosted zone to read its VPC associations. Public zones are skipped, since they have none.

  Hosted zones are added as informational `route53-hosted-zone` nodes, identified by their ARN. Each one reports its id, name, whether it is private, comment, record count and VPC associations (VPC id and region) on `hostedZone`.

  Record nodes now report the hosted zone they are defined in on `route53.hostedZone`, including the zone's VPC associations when it is private.

  Private hosted zones are linked to each associated VPC with a zone → VPC edge. Only VPCs found in the EC2 scan are linked, as a zone can be associated with VPCs in other accounts.

## 0.10.0

### Minor Changes

- [#230](https://github.com/infrascan/infrascan/pull/230) [`4c24deb5222947681838941f5f81a70280f3624e`](https://github.com/infrascan/infrascan/commit/4c24deb5222947681838941f5f81a70280f3624e) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Fix the adaptive retry rate limiter never engaging, which left large scans hammering throttled APIs. The SDK built its retry strategy with a stale `@smithy/util-retry` (3.x). Its rate limiter can't recognise the throttling errors today's AWS clients report, so it never slowed calls down. The SDK now passes each client retry settings (adaptive, 5 attempts, as before), and the client builds its own strategy with the retry code it ships with. `AWS_RETRY_MODE` and `AWS_MAX_ATTEMPTS` now take effect.

  **Breaking:** a scanner's `getClient` third parameter is now `retryConfig: ClientRetryConfig`. It takes either retry settings (`{ retryMode, maxAttempts }`) or a strategy object, as before. Clients pass it through the new `resolveClientRetryOptions` helper from `@infrascan/core`, which returns options to spread into the client's constructor. `performScan`'s `opts.retryStrategy` is now `opts.retryConfig` and takes either form. Upgrade the SDK and every scanner together: a scanner built before this would treat the SDK's settings object as a strategy.

### Patch Changes

- [#231](https://github.com/infrascan/infrascan/pull/231) [`24c45e31b0bff56ec604ad160d30dad222743b00`](https://github.com/infrascan/infrascan/commit/24c45e31b0bff56ec604ad160d30dad222743b00) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Stop dropping the rest of a paginated listing when one call is still throttled after the AWS SDK's retries. Scanners now wait and try the call again (after 2s, 5s, then 10s) before giving up, using the new `withThrottleRecovery` helper in `@infrascan/core`, and IAM role scans do the same. When paging still stops partway, the scan logs that the getter's results are incomplete, rather than silently recording only the pages it got.

- Updated dependencies [[`4c24deb5222947681838941f5f81a70280f3624e`](https://github.com/infrascan/infrascan/commit/4c24deb5222947681838941f5f81a70280f3624e), [`24c45e31b0bff56ec604ad160d30dad222743b00`](https://github.com/infrascan/infrascan/commit/24c45e31b0bff56ec604ad160d30dad222743b00)]:
  - @infrascan/core@0.8.0

## 0.9.0

### Minor Changes

- [#182](https://github.com/infrascan/infrascan/pull/182) [`9d4b67c202f3d9521592a7a9c6d7b9860a1632dc`](https://github.com/infrascan/infrascan/commit/9d4b67c202f3d9521592a7a9c6d7b9860a1632dc) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Surface CAA records on Route 53 record nodes. Each record now carries `route53.caa`, the CAA record set (name and values) that governs which certificate authorities may issue certificates for it: the set on the record's own name, or else the closest parent name in the same hosted zone.

### Patch Changes

- Updated dependencies []:
  - @infrascan/core@0.7.0

## 0.8.0

### Minor Changes

- [#168](https://github.com/infrascan/infrascan/pull/168) [`eaa5e6477fca427c15641c4a4e2693e0ed171aa5`](https://github.com/infrascan/infrascan/commit/eaa5e6477fca427c15641c4a4e2693e0ed171aa5) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Scanners accept an optional `logger` (the new `Logger` type from `@infrascan/shared-types`), which defaults to `console`. Each getter takes it as a fourth argument and `getEdges` as a second. Errors caught while scanning are now logged with `logger.warn` (retryable and unretryable AWS errors) and `logger.error` (unexpected errors) instead of `console.log`, so with the default logger they go to stderr rather than stdout.

### Patch Changes

- Updated dependencies []:
  - @infrascan/core@0.7.0

## 0.7.0

### Minor Changes

- [#140](https://github.com/infrascan/infrascan/pull/140) [`165992be8b0f166577002c66d4079308b0bb236a`](https://github.com/infrascan/infrascan/commit/165992be8b0f166577002c66d4079308b0bb236a) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Upgrade @aws-sdk dependencies and standardize versions in pnpm catalog.

### Patch Changes

- Updated dependencies [[`a0aa145035349b9a9a4e82013daedea3f7f45925`](https://github.com/infrascan/infrascan/commit/a0aa145035349b9a9a4e82013daedea3f7f45925), [`165992be8b0f166577002c66d4079308b0bb236a`](https://github.com/infrascan/infrascan/commit/165992be8b0f166577002c66d4079308b0bb236a)]:
  - @infrascan/core@0.7.0

## 0.6.2

### Patch Changes

- Updated dependencies [[`87e6cc3b6f3342902aeab7b3c6e1349865bd8be1`](https://github.com/infrascan/infrascan/commit/87e6cc3b6f3342902aeab7b3c6e1349865bd8be1)]:
  - @infrascan/core@0.6.0

## 0.6.1

### Patch Changes

- [#125](https://github.com/infrascan/infrascan/pull/125) [`fd7c58d1e968ea031cdcf03064d237de2f2067cd`](https://github.com/infrascan/infrascan/commit/fd7c58d1e968ea031cdcf03064d237de2f2067cd) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Bug fix in IAM role and Route53 edge calculations

## 0.6.0

### Minor Changes

- [#123](https://github.com/infrascan/infrascan/pull/123) [`d05dc6ffe36f6b219964407b63b002520cf89795`](https://github.com/infrascan/infrascan/commit/d05dc6ffe36f6b219964407b63b002520cf89795) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Introduce informational node support

## 0.5.1

### Patch Changes

- [#119](https://github.com/infrascan/infrascan/pull/119) [`1cfec050c183cd3027819013096387fe7ccc0ca5`](https://github.com/infrascan/infrascan/commit/1cfec050c183cd3027819013096387fe7ccc0ca5) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Correct CNAME check for domains - remove trailing '.' on known AWS targets

## 0.5.0

### Minor Changes

- [#117](https://github.com/infrascan/infrascan/pull/117) [`431121af5eb8a01099f778914dbf6aadd37958b1`](https://github.com/infrascan/infrascan/commit/431121af5eb8a01099f778914dbf6aadd37958b1) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Account for manual CNAMEs in route53 matching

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

## 0.2.4

### Patch Changes

- Updated dependencies [[`647a680`](https://github.com/infrascan/infrascan/commit/647a680af9efc08107a6f315a0d0aedb630559ec)]:
  - @infrascan/core@0.2.3

## 0.2.3

### Patch Changes

- [#56](https://github.com/infrascan/infrascan/pull/56) [`4b6911d`](https://github.com/infrascan/infrascan/commit/4b6911d07cfc846389c30317becdf63e95768386) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Update to include support scanner level retry strategies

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
