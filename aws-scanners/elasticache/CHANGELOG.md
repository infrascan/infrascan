# @infrascan/aws-elasticache-scanner

## 0.2.2

### Patch Changes

- Updated dependencies [[`ef757bbbf5e39dec3063a292072768b40b7ea63b`](https://github.com/infrascan/infrascan/commit/ef757bbbf5e39dec3063a292072768b40b7ea63b)]:
  - @infrascan/core@0.9.0

## 0.2.1

### Patch Changes

- Updated dependencies [[`3da47b26267f9dcf81f4b8394eac7075411520c1`](https://github.com/infrascan/infrascan/commit/3da47b26267f9dcf81f4b8394eac7075411520c1)]:
  - @infrascan/core@0.8.1

## 0.2.0

### Minor Changes

- [#230](https://github.com/infrascan/infrascan/pull/230) [`4c24deb5222947681838941f5f81a70280f3624e`](https://github.com/infrascan/infrascan/commit/4c24deb5222947681838941f5f81a70280f3624e) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Fix the adaptive retry rate limiter never engaging, which left large scans hammering throttled APIs. The SDK built its retry strategy with a stale `@smithy/util-retry` (3.x). Its rate limiter can't recognise the throttling errors today's AWS clients report, so it never slowed calls down. The SDK now passes each client retry settings (adaptive, 5 attempts, as before), and the client builds its own strategy with the retry code it ships with. `AWS_RETRY_MODE` and `AWS_MAX_ATTEMPTS` now take effect.

  **Breaking:** a scanner's `getClient` third parameter is now `retryConfig: ClientRetryConfig`. It takes either retry settings (`{ retryMode, maxAttempts }`) or a strategy object, as before. Clients pass it through the new `resolveClientRetryOptions` helper from `@infrascan/core`, which returns options to spread into the client's constructor. `performScan`'s `opts.retryStrategy` is now `opts.retryConfig` and takes either form. Upgrade the SDK and every scanner together: a scanner built before this would treat the SDK's settings object as a strategy.

### Patch Changes

- [#231](https://github.com/infrascan/infrascan/pull/231) [`24c45e31b0bff56ec604ad160d30dad222743b00`](https://github.com/infrascan/infrascan/commit/24c45e31b0bff56ec604ad160d30dad222743b00) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Stop dropping the rest of a paginated listing when one call is still throttled after the AWS SDK's retries. Scanners now wait and try the call again (after 2s, 5s, then 10s) before giving up, using the new `withThrottleRecovery` helper in `@infrascan/core`, and IAM role scans do the same. When paging still stops partway, the scan logs that the getter's results are incomplete, rather than silently recording only the pages it got.

- Updated dependencies [[`4c24deb5222947681838941f5f81a70280f3624e`](https://github.com/infrascan/infrascan/commit/4c24deb5222947681838941f5f81a70280f3624e), [`24c45e31b0bff56ec604ad160d30dad222743b00`](https://github.com/infrascan/infrascan/commit/24c45e31b0bff56ec604ad160d30dad222743b00)]:
  - @infrascan/core@0.8.0

## 0.1.0

### Minor Changes

- [#206](https://github.com/infrascan/infrascan/pull/206) [`2b3a78f7bf6fb2354bb36327a660d8081a4e6dbb`](https://github.com/infrascan/infrascan/commit/2b3a78f7bf6fb2354bb36327a660d8081a4e6dbb) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Add an ElastiCache scanner. It draws Valkey and Redis OSS replication groups, with their member cache clusters nested inside, standalone cache clusters (including Memcached) and serverless caches as visual nodes. Each records its engine, endpoints, encryption and network placement. Replication groups and standalone clusters are linked to the CloudWatch log groups they deliver logs to and the SNS topics they notify. It is not yet registered in `@infrascan/aws`: that follows once this package is published.
