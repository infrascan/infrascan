# @infrascan/cli

## 0.9.0

### Minor Changes

- [#163](https://github.com/infrascan/infrascan/pull/163) [`c579c53265bb78311d4818650636040a310d1463`](https://github.com/infrascan/infrascan/commit/c579c53265bb78311d4818650636040a310d1463) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Add `infrascan quickstart`, which scans an account and writes both the visual and informational graphs in one step, with an in-place progress line. Credentials and regions are given as flags that mirror the scan config file. Output goes to a new temporary directory unless `--output` is given.

- [#163](https://github.com/infrascan/infrascan/pull/163) [`c579c53265bb78311d4818650636040a310d1463`](https://github.com/infrascan/infrascan/commit/c579c53265bb78311d4818650636040a310d1463) Thanks [@lfarrel6](https://github.com/lfarrel6)! - `infrascan quickstart` prompts for anything not given as a flag when run in a terminal: the credential source, the profile, and the regions to scan (with the default region preselected, after checking the credentials).

### Patch Changes

- Updated dependencies [[`c10dea0064a84e53f1681d4356a60ae88aaeb5e4`](https://github.com/infrascan/infrascan/commit/c10dea0064a84e53f1681d4356a60ae88aaeb5e4), [`2c09a3a5daf48f68482aea24ab2752cb92cda3de`](https://github.com/infrascan/infrascan/commit/2c09a3a5daf48f68482aea24ab2752cb92cda3de), [`3c8b0d23d7aa94039dfb2c5b43b9d41637abbaca`](https://github.com/infrascan/infrascan/commit/3c8b0d23d7aa94039dfb2c5b43b9d41637abbaca), [`6dd5312f698bab191b71de9aa38e0b13a6b88b22`](https://github.com/infrascan/infrascan/commit/6dd5312f698bab191b71de9aa38e0b13a6b88b22)]:
  - @infrascan/fs-connector@0.4.1
  - @infrascan/sdk@0.8.0
  - @infrascan/aws@0.6.6

## 0.8.1

### Patch Changes

- [#149](https://github.com/infrascan/infrascan/pull/149) [`d00b4eb21607aff73ab6fb3916a650d4f27adb81`](https://github.com/infrascan/infrascan/commit/d00b4eb21607aff73ab6fb3916a650d4f27adb81) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Serialization no longer deep-clones the whole graph for every node. Document the informational serializer in the CLI README.

- Updated dependencies [[`d00b4eb21607aff73ab6fb3916a650d4f27adb81`](https://github.com/infrascan/infrascan/commit/d00b4eb21607aff73ab6fb3916a650d4f27adb81)]:
  - @infrascan/informational-serializer@0.2.1

## 0.8.0

### Minor Changes

- [#140](https://github.com/infrascan/infrascan/pull/140) [`165992be8b0f166577002c66d4079308b0bb236a`](https://github.com/infrascan/infrascan/commit/165992be8b0f166577002c66d4079308b0bb236a) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Upgrade @aws-sdk dependencies and standardize versions in pnpm catalog.

### Patch Changes

- Updated dependencies [[`57b4130ed9b1679dc209e1c1c0c10f2d4f3b06fb`](https://github.com/infrascan/infrascan/commit/57b4130ed9b1679dc209e1c1c0c10f2d4f3b06fb), [`165992be8b0f166577002c66d4079308b0bb236a`](https://github.com/infrascan/infrascan/commit/165992be8b0f166577002c66d4079308b0bb236a)]:
  - @infrascan/aws@0.6.0
  - @infrascan/fs-connector@0.4.0
  - @infrascan/sdk@0.7.0

## 0.7.1

### Patch Changes

- [#129](https://github.com/infrascan/infrascan/pull/129) [`ad016a18f6ce5c9a2aac88ae46072300a22e1c1b`](https://github.com/infrascan/infrascan/commit/ad016a18f6ce5c9a2aac88ae46072300a22e1c1b) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Update aws utility dependencies

- Updated dependencies [[`ad016a18f6ce5c9a2aac88ae46072300a22e1c1b`](https://github.com/infrascan/infrascan/commit/ad016a18f6ce5c9a2aac88ae46072300a22e1c1b)]:
  - @infrascan/sdk@0.6.2
  - @infrascan/aws@0.5.5

## 0.7.0

### Minor Changes

- [#123](https://github.com/infrascan/infrascan/pull/123) [`d05dc6ffe36f6b219964407b63b002520cf89795`](https://github.com/infrascan/infrascan/commit/d05dc6ffe36f6b219964407b63b002520cf89795) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Introduce informational node support

### Patch Changes

- Updated dependencies [[`d05dc6ffe36f6b219964407b63b002520cf89795`](https://github.com/infrascan/infrascan/commit/d05dc6ffe36f6b219964407b63b002520cf89795)]:
  - @infrascan/informational-serializer@0.2.0
  - @infrascan/sdk@0.6.0
  - @infrascan/cytoscape-serializer@0.3.4
  - @infrascan/aws@0.5.4

## 0.6.0

### Minor Changes

- [#89](https://github.com/infrascan/infrascan/pull/89) [`913867b73a72791c79a69ebfec8bf94331654c1d`](https://github.com/infrascan/infrascan/commit/913867b73a72791c79a69ebfec8bf94331654c1d) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Update CLI to use new scanners, adopting breaking change in graph output

### Patch Changes

- Updated dependencies [[`913867b73a72791c79a69ebfec8bf94331654c1d`](https://github.com/infrascan/infrascan/commit/913867b73a72791c79a69ebfec8bf94331654c1d)]:
  - @infrascan/cytoscape-serializer@0.3.0
  - @infrascan/fs-connector@0.3.0
  - @infrascan/aws@0.5.0
  - @infrascan/sdk@0.5.0

## 0.5.0

### Minor Changes

- [#86](https://github.com/infrascan/infrascan/pull/86) [`d3110c2`](https://github.com/infrascan/infrascan/commit/d3110c2197be872ca72667aad552f33dead5271c) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Introduce render command to make it easier to open generated graphs in the browser.

### Patch Changes

- [#84](https://github.com/infrascan/infrascan/pull/84) [`437026c`](https://github.com/infrascan/infrascan/commit/437026cc278ec4b380bcaf3a7a675f3762ce3bea) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Bump aws client sdk versions to remove vulnerable dependency

- Updated dependencies [[`d3110c2`](https://github.com/infrascan/infrascan/commit/d3110c2197be872ca72667aad552f33dead5271c), [`437026c`](https://github.com/infrascan/infrascan/commit/437026cc278ec4b380bcaf3a7a675f3762ce3bea)]:
  - @infrascan/sdk@0.4.2
  - @infrascan/cytoscape-serializer@0.2.1

## 0.4.0

### Minor Changes

- [#77](https://github.com/infrascan/infrascan/pull/77) [`21d4ecf`](https://github.com/infrascan/infrascan/commit/21d4ecf4b7fec31f4ac7b2cc5857aa5d2b725075) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Migrate all packages to consume new graph model

### Patch Changes

- Updated dependencies [[`21d4ecf`](https://github.com/infrascan/infrascan/commit/21d4ecf4b7fec31f4ac7b2cc5857aa5d2b725075), [`21d4ecf`](https://github.com/infrascan/infrascan/commit/21d4ecf4b7fec31f4ac7b2cc5857aa5d2b725075)]:
  - @infrascan/cytoscape-serializer@0.2.0
  - @infrascan/sdk@0.4.0
  - @infrascan/aws@0.4.1

## 0.3.1

### Patch Changes

- Updated dependencies [[`1efd3c4`](https://github.com/infrascan/infrascan/commit/1efd3c40e42f824dab57e91269a1cfe83262d27e)]:
  - @infrascan/aws@0.4.0

## 0.3.0

### Minor Changes

- [#52](https://github.com/infrascan/infrascan/pull/52) [`9a82eb5`](https://github.com/infrascan/infrascan/commit/9a82eb5033c64478a4bf379b4e0a6c42767c84e6) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Add support for using the default node credential provider chain when no config given, expose region flag to filter regions to scan

### Patch Changes

- Updated dependencies [[`9a82eb5`](https://github.com/infrascan/infrascan/commit/9a82eb5033c64478a4bf379b4e0a6c42767c84e6)]:
  - @infrascan/sdk@0.3.1

## 0.2.4

### Patch Changes

- [#50](https://github.com/infrascan/infrascan/pull/50) [`dd0ebfe`](https://github.com/infrascan/infrascan/commit/dd0ebfe60b09335cf9ffecc6045b8aff18029d6e) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Update `@infrascan/sdk` dependency to use new credential provider factories. Add dependency on `@smithy/shared-ini-file-loader` to override the default region in `@infrascan/sdk` when there is a local default region set.

- Updated dependencies [[`dd0ebfe`](https://github.com/infrascan/infrascan/commit/dd0ebfe60b09335cf9ffecc6045b8aff18029d6e)]:
  - @infrascan/sdk@0.3.0

## 0.2.3

### Patch Changes

- Updated dependencies [[`4e230a8`](https://github.com/infrascan/infrascan/commit/4e230a8ff973aaabd1fe621262b0bf67dc982156)]:
  - @infrascan/aws@0.3.0

## 0.2.2

### Patch Changes

- [#41](https://github.com/infrascan/infrascan/pull/41) [`c84fa87`](https://github.com/infrascan/infrascan/commit/c84fa87fa66fef97533ea597f431c8fe135cf1b2) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Update documentation and add missing keywords to package.json

- Updated dependencies [[`c84fa87`](https://github.com/infrascan/infrascan/commit/c84fa87fa66fef97533ea597f431c8fe135cf1b2)]:
  - @infrascan/fs-connector@0.2.2
  - @infrascan/aws@0.2.1
  - @infrascan/sdk@0.2.2

## 0.2.1

### Patch Changes

- [#39](https://github.com/infrascan/infrascan/pull/39) [`36cccd6`](https://github.com/infrascan/infrascan/commit/36cccd6b2d87d3969ae1cf9b9a354f6e1b43f757) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Update CLI bin name to infrascan

## 0.2.0

### Minor Changes

- 7d71a0e: Restructure the project into per service scanner modules. Each module must be registered with the SDK for the service to be scanned and graphed.

  The initial implementation for Infrascan used a single config file which defined the scanning approach for every service, and their graph structure. It very quickly became difficult to debug, and reason about. The core logic was also completely untestable in any sane way.

  This release is a rewrite of the entire project. The SDK by default will do nothing. Each individual service's scanner has to be registered into an instance of the SDK for it to be scanned or graphed. This reduces the SDK complexity massively, as it only needs to step through the registered services and call into their APIs.

### Patch Changes

- Updated dependencies [7d71a0e]
  - @infrascan/fs-connector@0.2.0
  - @infrascan/aws@0.2.0
  - @infrascan/sdk@0.2.0
