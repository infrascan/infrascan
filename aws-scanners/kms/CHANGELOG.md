# @infrascan/aws-kms-scanner

## 0.2.0

### Minor Changes

- [#230](https://github.com/infrascan/infrascan/pull/230) [`4c24deb5222947681838941f5f81a70280f3624e`](https://github.com/infrascan/infrascan/commit/4c24deb5222947681838941f5f81a70280f3624e) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Fix the adaptive retry rate limiter never engaging, which left large scans hammering throttled APIs. The SDK built its retry strategy with a stale `@smithy/util-retry` (3.x). Its rate limiter can't recognise the throttling errors today's AWS clients report, so it never slowed calls down. The SDK now passes each client retry settings (adaptive, 5 attempts, as before), and the client builds its own strategy with the retry code it ships with. `AWS_RETRY_MODE` and `AWS_MAX_ATTEMPTS` now take effect.

  **Breaking:** a scanner's `getClient` third parameter is now `retryConfig: ClientRetryConfig`. It takes either retry settings (`{ retryMode, maxAttempts }`) or a strategy object, as before. Clients pass it through the new `resolveClientRetryOptions` helper from `@infrascan/core`, which returns options to spread into the client's constructor. `performScan`'s `opts.retryStrategy` is now `opts.retryConfig` and takes either form. Upgrade the SDK and every scanner together: a scanner built before this would treat the SDK's settings object as a strategy.

### Patch Changes

- [#231](https://github.com/infrascan/infrascan/pull/231) [`24c45e31b0bff56ec604ad160d30dad222743b00`](https://github.com/infrascan/infrascan/commit/24c45e31b0bff56ec604ad160d30dad222743b00) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Stop dropping the rest of a paginated listing when one call is still throttled after the AWS SDK's retries. Scanners now wait and try the call again (after 2s, 5s, then 10s) before giving up, using the new `withThrottleRecovery` helper in `@infrascan/core`, and IAM role scans do the same. When paging still stops partway, the scan logs that the getter's results are incomplete, rather than silently recording only the pages it got.

- Updated dependencies [[`4c24deb5222947681838941f5f81a70280f3624e`](https://github.com/infrascan/infrascan/commit/4c24deb5222947681838941f5f81a70280f3624e), [`24c45e31b0bff56ec604ad160d30dad222743b00`](https://github.com/infrascan/infrascan/commit/24c45e31b0bff56ec604ad160d30dad222743b00)]:
  - @infrascan/core@0.8.0

## 0.1.2

### Patch Changes

- [#205](https://github.com/infrascan/infrascan/pull/205) [`e847a42a491a747c72570fdd2ba12185435bfb05`](https://github.com/infrascan/infrascan/commit/e847a42a491a747c72570fdd2ba12185435bfb05) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Mark KMS key nodes as visual, so they are drawn in rendered graphs instead of only appearing in the informational graph.

## 0.1.1

### Patch Changes

- [#197](https://github.com/infrascan/infrascan/pull/197) [`ea0ee552033a770fc37e277748b417eb7f493640`](https://github.com/infrascan/infrascan/commit/ea0ee552033a770fc37e277748b417eb7f493640) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Republish with real dependency ranges. Version 0.1.0 of each package was published with unresolved `workspace:^` specs, so it can't be installed from the registry (this also broke `npm i -g @infrascan/cli`).

## 0.1.0

### Minor Changes

- [#183](https://github.com/infrascan/infrascan/pull/183) [`6370423b7eadd7e66ac2917f2d94dc4a2cf7e5ee`](https://github.com/infrascan/infrascan/commit/6370423b7eadd7e66ac2917f2d94dc4a2cf7e5ee) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Add a KMS scanner. It records a regional inventory of KMS keys, with each key's spec, usage, origin, manager, state and algorithms, so asymmetric (RSA/ECC) keys can be told apart from symmetric ones. The aliases targeting each key are attached to its node.

### Patch Changes

- Updated dependencies []:
  - @infrascan/core@0.7.0
