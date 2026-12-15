# @infrascan/aws-eventbridge-scanner

## 0.4.2

### Patch Changes

- Updated dependencies [[`ef757bbbf5e39dec3063a292072768b40b7ea63b`](https://github.com/infrascan/infrascan/commit/ef757bbbf5e39dec3063a292072768b40b7ea63b)]:
  - @infrascan/core@0.9.0

## 0.4.1

### Patch Changes

- Updated dependencies [[`3da47b26267f9dcf81f4b8394eac7075411520c1`](https://github.com/infrascan/infrascan/commit/3da47b26267f9dcf81f4b8394eac7075411520c1)]:
  - @infrascan/core@0.8.1

## 0.4.0

### Minor Changes

- [#230](https://github.com/infrascan/infrascan/pull/230) [`4c24deb5222947681838941f5f81a70280f3624e`](https://github.com/infrascan/infrascan/commit/4c24deb5222947681838941f5f81a70280f3624e) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Fix the adaptive retry rate limiter never engaging, which left large scans hammering throttled APIs. The SDK built its retry strategy with a stale `@smithy/util-retry` (3.x). Its rate limiter can't recognise the throttling errors today's AWS clients report, so it never slowed calls down. The SDK now passes each client retry settings (adaptive, 5 attempts, as before), and the client builds its own strategy with the retry code it ships with. `AWS_RETRY_MODE` and `AWS_MAX_ATTEMPTS` now take effect.

  **Breaking:** a scanner's `getClient` third parameter is now `retryConfig: ClientRetryConfig`. It takes either retry settings (`{ retryMode, maxAttempts }`) or a strategy object, as before. Clients pass it through the new `resolveClientRetryOptions` helper from `@infrascan/core`, which returns options to spread into the client's constructor. `performScan`'s `opts.retryStrategy` is now `opts.retryConfig` and takes either form. Upgrade the SDK and every scanner together: a scanner built before this would treat the SDK's settings object as a strategy.

### Patch Changes

- [#231](https://github.com/infrascan/infrascan/pull/231) [`24c45e31b0bff56ec604ad160d30dad222743b00`](https://github.com/infrascan/infrascan/commit/24c45e31b0bff56ec604ad160d30dad222743b00) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Stop dropping the rest of a paginated listing when one call is still throttled after the AWS SDK's retries. Scanners now wait and try the call again (after 2s, 5s, then 10s) before giving up, using the new `withThrottleRecovery` helper in `@infrascan/core`, and IAM role scans do the same. When paging still stops partway, the scan logs that the getter's results are incomplete, rather than silently recording only the pages it got.

- Updated dependencies [[`4c24deb5222947681838941f5f81a70280f3624e`](https://github.com/infrascan/infrascan/commit/4c24deb5222947681838941f5f81a70280f3624e), [`24c45e31b0bff56ec604ad160d30dad222743b00`](https://github.com/infrascan/infrascan/commit/24c45e31b0bff56ec604ad160d30dad222743b00)]:
  - @infrascan/core@0.8.0

## 0.3.1

### Patch Changes

- [#181](https://github.com/infrascan/infrascan/pull/181) [`4b4dbe5a5465859bac5e37baab12989e3a35966b`](https://github.com/infrascan/infrascan/commit/4b4dbe5a5465859bac5e37baab12989e3a35966b) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Regenerate getters from the fixed codegen templates. Paginated getters with resolved parameters now copy those parameters for each page, so every stored page records the pagination token it was actually requested with rather than the last page's token. Generated files now also share a single SDK import block, and pagination fields consistently use bracket notation.

- Updated dependencies []:
  - @infrascan/core@0.7.0

## 0.3.0

### Minor Changes

- [#168](https://github.com/infrascan/infrascan/pull/168) [`eaa5e6477fca427c15641c4a4e2693e0ed171aa5`](https://github.com/infrascan/infrascan/commit/eaa5e6477fca427c15641c4a4e2693e0ed171aa5) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Scanners accept an optional `logger` (the new `Logger` type from `@infrascan/shared-types`), which defaults to `console`. Each getter takes it as a fourth argument and `getEdges` as a second. Errors caught while scanning are now logged with `logger.warn` (retryable and unretryable AWS errors) and `logger.error` (unexpected errors) instead of `console.log`, so with the default logger they go to stderr rather than stdout.

### Patch Changes

- Updated dependencies []:
  - @infrascan/core@0.7.0

## 0.2.0

### Minor Changes

- [#141](https://github.com/infrascan/infrascan/pull/141) [`57b4130ed9b1679dc209e1c1c0c10f2d4f3b06fb`](https://github.com/infrascan/infrascan/commit/57b4130ed9b1679dc209e1c1c0c10f2d4f3b06fb) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Add an EventBridge scanner. It graphs event buses, rules and API destinations, with edges from each bus to its rules, from each rule to its targets and target dead-letter queues, and from each bus to its dead-letter queue. The scanner is registered in `@infrascan/aws`.

### Patch Changes

- Updated dependencies [[`a0aa145035349b9a9a4e82013daedea3f7f45925`](https://github.com/infrascan/infrascan/commit/a0aa145035349b9a9a4e82013daedea3f7f45925), [`165992be8b0f166577002c66d4079308b0bb236a`](https://github.com/infrascan/infrascan/commit/165992be8b0f166577002c66d4079308b0bb236a)]:
  - @infrascan/core@0.7.0
