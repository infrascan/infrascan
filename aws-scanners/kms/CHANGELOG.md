# @infrascan/aws-kms-scanner

## 0.1.1

### Patch Changes

- [#197](https://github.com/infrascan/infrascan/pull/197) [`ea0ee552033a770fc37e277748b417eb7f493640`](https://github.com/infrascan/infrascan/commit/ea0ee552033a770fc37e277748b417eb7f493640) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Republish with real dependency ranges. Version 0.1.0 of each package was published with unresolved `workspace:^` specs, so it can't be installed from the registry (this also broke `npm i -g @infrascan/cli`).

## 0.1.0

### Minor Changes

- [#183](https://github.com/infrascan/infrascan/pull/183) [`6370423b7eadd7e66ac2917f2d94dc4a2cf7e5ee`](https://github.com/infrascan/infrascan/commit/6370423b7eadd7e66ac2917f2d94dc4a2cf7e5ee) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Add a KMS scanner. It records a regional inventory of KMS keys, with each key's spec, usage, origin, manager, state and algorithms, so asymmetric (RSA/ECC) keys can be told apart from symmetric ones. The aliases targeting each key are attached to its node.

### Patch Changes

- Updated dependencies []:
  - @infrascan/core@0.7.0
