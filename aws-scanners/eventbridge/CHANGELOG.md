# @infrascan/aws-eventbridge-scanner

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
