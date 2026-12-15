# @infrascan/aws-ec2-scanner

## 0.12.2

### Patch Changes

- Updated dependencies [[`ef757bbbf5e39dec3063a292072768b40b7ea63b`](https://github.com/infrascan/infrascan/commit/ef757bbbf5e39dec3063a292072768b40b7ea63b)]:
  - @infrascan/core@0.9.0

## 0.12.1

### Patch Changes

- [#232](https://github.com/infrascan/infrascan/pull/232) [`8c38e79d584a565bf656496e694c605aaf13719d`](https://github.com/infrascan/infrascan/commit/8c38e79d584a565bf656496e694c605aaf13719d) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Page through every list call, so large accounts are scanned in full, and ask for bigger pages so scans make fewer calls.

  - DynamoDB `ListTables`, ECS `ListClusters`/`ListServices`/`ListTasks`, ELB `DescribeLoadBalancers`/`DescribeTargetGroups`/`DescribeListeners`/`DescribeRules`, Route 53 `ListHostedZonesByName`/`ListResourceRecordSets`, S3 `ListBuckets`, SNS `ListTopics`/`ListSubscriptionsByTopic` and SQS `ListQueues` now follow their pagination tokens instead of keeping only the first page.
  - Bigger pages: EC2 `DescribeNetworkInterfaces` and `DescribeNatGateways` (10 → 1,000), Auto Scaling (50 → 100), KMS `ListKeys` (100 → 1,000) and `ListAliases` (50 → 100), Step Functions `ListStateMachines` (100 → 1,000).
  - ECS: `ListServices` now pages 10 services at a time, as `DescribeServices` accepts no more than 10, and `DescribeServices`/`DescribeTasks` now pair each page's services and tasks with the right cluster, rather than misaligning them when a cluster had none.
  - Scanner configs can page on several request fields at once with `paginationToken.extra`, as Route 53 requires.

- Updated dependencies [[`3da47b26267f9dcf81f4b8394eac7075411520c1`](https://github.com/infrascan/infrascan/commit/3da47b26267f9dcf81f4b8394eac7075411520c1)]:
  - @infrascan/core@0.8.1

## 0.12.0

### Minor Changes

- [#230](https://github.com/infrascan/infrascan/pull/230) [`4c24deb5222947681838941f5f81a70280f3624e`](https://github.com/infrascan/infrascan/commit/4c24deb5222947681838941f5f81a70280f3624e) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Fix the adaptive retry rate limiter never engaging, which left large scans hammering throttled APIs. The SDK built its retry strategy with a stale `@smithy/util-retry` (3.x). Its rate limiter can't recognise the throttling errors today's AWS clients report, so it never slowed calls down. The SDK now passes each client retry settings (adaptive, 5 attempts, as before), and the client builds its own strategy with the retry code it ships with. `AWS_RETRY_MODE` and `AWS_MAX_ATTEMPTS` now take effect.

  **Breaking:** a scanner's `getClient` third parameter is now `retryConfig: ClientRetryConfig`. It takes either retry settings (`{ retryMode, maxAttempts }`) or a strategy object, as before. Clients pass it through the new `resolveClientRetryOptions` helper from `@infrascan/core`, which returns options to spread into the client's constructor. `performScan`'s `opts.retryStrategy` is now `opts.retryConfig` and takes either form. Upgrade the SDK and every scanner together: a scanner built before this would treat the SDK's settings object as a strategy.

### Patch Changes

- [#231](https://github.com/infrascan/infrascan/pull/231) [`24c45e31b0bff56ec604ad160d30dad222743b00`](https://github.com/infrascan/infrascan/commit/24c45e31b0bff56ec604ad160d30dad222743b00) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Stop dropping the rest of a paginated listing when one call is still throttled after the AWS SDK's retries. Scanners now wait and try the call again (after 2s, 5s, then 10s) before giving up, using the new `withThrottleRecovery` helper in `@infrascan/core`, and IAM role scans do the same. When paging still stops partway, the scan logs that the getter's results are incomplete, rather than silently recording only the pages it got.

- Updated dependencies [[`4c24deb5222947681838941f5f81a70280f3624e`](https://github.com/infrascan/infrascan/commit/4c24deb5222947681838941f5f81a70280f3624e), [`24c45e31b0bff56ec604ad160d30dad222743b00`](https://github.com/infrascan/infrascan/commit/24c45e31b0bff56ec604ad160d30dad222743b00)]:
  - @infrascan/core@0.8.0

## 0.11.1

### Patch Changes

- [#181](https://github.com/infrascan/infrascan/pull/181) [`4b4dbe5a5465859bac5e37baab12989e3a35966b`](https://github.com/infrascan/infrascan/commit/4b4dbe5a5465859bac5e37baab12989e3a35966b) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Regenerate getters from the fixed codegen templates. Paginated getters with resolved parameters now copy those parameters for each page, so every stored page records the pagination token it was actually requested with rather than the last page's token. Generated files now also share a single SDK import block, and pagination fields consistently use bracket notation.

- Updated dependencies []:
  - @infrascan/core@0.7.0

## 0.11.0

### Minor Changes

- [#168](https://github.com/infrascan/infrascan/pull/168) [`eaa5e6477fca427c15641c4a4e2693e0ed171aa5`](https://github.com/infrascan/infrascan/commit/eaa5e6477fca427c15641c4a4e2693e0ed171aa5) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Scanners accept an optional `logger` (the new `Logger` type from `@infrascan/shared-types`), which defaults to `console`. Each getter takes it as a fourth argument and `getEdges` as a second. Errors caught while scanning are now logged with `logger.warn` (retryable and unretryable AWS errors) and `logger.error` (unexpected errors) instead of `console.log`, so with the default logger they go to stderr rather than stdout.

### Patch Changes

- Updated dependencies []:
  - @infrascan/core@0.7.0

## 0.10.0

### Minor Changes

- [#154](https://github.com/infrascan/infrascan/pull/154) [`102745fcfb6e6d7275b06665746d2097c4a167dd`](https://github.com/infrascan/infrascan/commit/102745fcfb6e6d7275b06665746d2097c4a167dd) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Record more network facts as AWS reports them:

  - Subnets: `subnet.subnetId`, `vpcId`, `availabilityZoneId`, `ownerId` and `customerOwnedIpv4Pool` (no longer listed as a `cidrBlock` in `network.reservedAddresses`), plus `subnet.routeTable` (`{ id, associationId?, main, implicit }`, `implicit` when the VPC's main route table applies) and `subnet.networkAcl` (`{ id, associationId, isDefault }`), joined from the route table and network ACL state and left out when that state is missing.
  - Network interfaces: `operator`, `ipOwnerId`, every private IPv4 address (`privateIpAddresses`, with its public association), `ipv6Addresses` (also in `network.assignedAddresses.ipv6`), and `owner` (`{ type, id }`) when a NAT gateway or VPC endpoint lists the interface or the attachment names an instance.
  - VPC endpoints: `serviceNetworkArn`, `resourceConfigurationArn`, `serviceRegion`, `lastError`, `failureReason`, `ipv4Prefixes` and `ipv6Prefixes`.
  - VPCs no longer list the primary CIDR block twice in `network.reservedAddresses`.
  - `GetManagedPrefixListEntries` is now a hand-written getter. It fetches entries for every customer managed prefix list and for every AWS managed list that a scanned route table route or security group rule (ingress or egress) references, so those AWS managed lists (e.g. S3, DynamoDB, CloudFront origin-facing) carry their entries. Lists are fetched once each in id order, each page with its own parameters, and a failure for one list does not stop the others.
  - `DescribeSubnets` now sends a proper `vpc-id` filter; the previous bare VPC id was dropped by the SDK, so every call returned every subnet.

  Tag shape changes: NAT gateway and network interface `tags` are now `{ key, value }` (previously `{ key, val }`), and are left out rather than `[]` when there are none. Launch template `tags` are now the template's own tags from `DescribeLaunchTemplates`; the `TagSpecifications` in the launch data (tags for launched resources, previously flattened into `tags` as `{ key: "<resourceType>:<key>", val }`) move to a new `launchTemplate` component as `tagSpecifications: [{ resourceType, tags: [{ key, value }] }]`, next to the template id, name, version number, version description and default-version flag.

- [#154](https://github.com/infrascan/infrascan/pull/154) [`102745fcfb6e6d7275b06665746d2097c4a167dd`](https://github.com/infrascan/infrascan/commit/102745fcfb6e6d7275b06665746d2097c4a167dd) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Map transit gateways, transit gateway attachments and VPC peering connections that several scanned accounts or regions report (RAM shared, cross-account, cross-region) to one node each. `tenant.tenantId` now comes from the AWS owner field (`OwnerId`, `ResourceOwnerId`, the peering requester's `OwnerId`) instead of the scanning account. The node sits under the owner's region when the owner's account and region were scanned, and is otherwise a root node with no parent. Previously the second copy was dropped as a node conflict and the survivor's tenant and parent depended on scan order. Transit gateway peering attachments are now keyed `<attachment id>:<transit gateway id>`, one node per end, with the attachment id in `transitGatewayAttachment.attachmentId`.

  Managed prefix list node ids (and `resource.id`) are now `<account id>:<pl-…>` for every list, customer and AWS managed, because AWS managed lists have the same id in every account of a region and customer managed lists can be shared through RAM. Each scanned account gets its own node, with that account as tenant and its region as parent. The `pl-…` id that route tables, security group rules and endpoints reference is in the new `prefixList.prefixListId`.

## 0.9.0

### Minor Changes

- [#152](https://github.com/infrascan/infrascan/pull/152) [`fae33ebe215aba1b5fec4601b8a66dad59475eab`](https://github.com/infrascan/infrascan/commit/fae33ebe215aba1b5fec4601b8a66dad59475eab) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Add graph nodes for route tables, network ACLs, VPC endpoints, internet and egress-only internet gateways, VPN gateways, VPC peering connections, transit gateways and their attachments, managed prefix lists (with entries for customer managed lists), DHCP options, flow logs and Elastic IPs. The scanner now also calls `DescribeVpcAttribute`, `DescribeRouteTables`, `DescribeInternetGateways`, `DescribeEgressOnlyInternetGateways`, `DescribeVpcEndpoints`, `DescribeNetworkAcls`, `DescribeVpcPeeringConnections`, `DescribeTransitGateways`, `DescribeTransitGatewayAttachments`, `DescribeVpnGateways`, `DescribeManagedPrefixLists`, `GetManagedPrefixListEntries`, `DescribeDhcpOptions`, `DescribeFlowLogs` and `DescribeAddresses` (see the README for the IAM permissions), and paginates `DescribeVpcs`. VPC nodes gain `enableDnsSupport` / `enableDnsHostnames`, security groups gain `network.egressRules`, network interfaces a `networkInterface` component and NAT gateways a `natGateway` component. Existing node ids and fields are unchanged.

## 0.8.1

### Patch Changes

- [#149](https://github.com/infrascan/infrascan/pull/149) [`d00b4eb21607aff73ab6fb3916a650d4f27adb81`](https://github.com/infrascan/infrascan/commit/d00b4eb21607aff73ab6fb3916a650d4f27adb81) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Record the VPC of subnets and security groups in `network.vpc.id`.

## 0.8.0

### Minor Changes

- [#140](https://github.com/infrascan/infrascan/pull/140) [`165992be8b0f166577002c66d4079308b0bb236a`](https://github.com/infrascan/infrascan/commit/165992be8b0f166577002c66d4079308b0bb236a) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Upgrade @aws-sdk dependencies and standardize versions in pnpm catalog.

### Patch Changes

- [#138](https://github.com/infrascan/infrascan/pull/138) [`a0aa145035349b9a9a4e82013daedea3f7f45925`](https://github.com/infrascan/infrascan/commit/a0aa145035349b9a9a4e82013daedea3f7f45925) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Normalize timestamp fields in entity ETLs to a numeric millisecond epoch with `tryNormalizeDateEpoch`. With the `Serialized` lifecycle type now typing rehydrated state honestly (persisted `Date` fields are ISO strings at ETL time), these sites are updated to normalize at runtime rather than assume a live `Date` — a belt-and-suspenders pairing with the compile-time type, since TypeScript does not enforce types at runtime. This also fixes the graphing crash where `Date`-typed fields (e.g. ec2 launch template `CreateTime`, lambda `StartingPositionTimestamp`) had `toISOString()` called on what was actually a string. Timestamp node properties (`audit.createdAt`, dynamodb throughput/archive dates, lambda `startingPositionTimestamp`) are now numeric epochs; the sqs scanner already computed an epoch and now emits it as a number rather than a string.

- Updated dependencies [[`a0aa145035349b9a9a4e82013daedea3f7f45925`](https://github.com/infrascan/infrascan/commit/a0aa145035349b9a9a4e82013daedea3f7f45925), [`165992be8b0f166577002c66d4079308b0bb236a`](https://github.com/infrascan/infrascan/commit/165992be8b0f166577002c66d4079308b0bb236a)]:
  - @infrascan/core@0.7.0

## 0.7.1

### Patch Changes

- Updated dependencies [[`87e6cc3b6f3342902aeab7b3c6e1349865bd8be1`](https://github.com/infrascan/infrascan/commit/87e6cc3b6f3342902aeab7b3c6e1349865bd8be1)]:
  - @infrascan/core@0.6.0

## 0.7.0

### Minor Changes

- [#130](https://github.com/infrascan/infrascan/pull/130) [`ae9bfbc219dad11f38c4449f0e2478f3e8585878`](https://github.com/infrascan/infrascan/commit/ae9bfbc219dad11f38c4449f0e2478f3e8585878) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Add support for scanning network interfaces and nat gateways

## 0.6.0

### Minor Changes

- [#127](https://github.com/infrascan/infrascan/pull/127) [`dd08208963705f2211ea1db16983bb4034ee5446`](https://github.com/infrascan/infrascan/commit/dd08208963705f2211ea1db16983bb4034ee5446) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Introduce launch templates into EC2 scans, extend audit component to include version numbers

## 0.5.0

### Minor Changes

- [#123](https://github.com/infrascan/infrascan/pull/123) [`d05dc6ffe36f6b219964407b63b002520cf89795`](https://github.com/infrascan/infrascan/commit/d05dc6ffe36f6b219964407b63b002520cf89795) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Introduce informational node support

## 0.4.1

### Patch Changes

- [#107](https://github.com/infrascan/infrascan/pull/107) [`4530ad2554c3b44c4fec85dfe3b2da10440593f6`](https://github.com/infrascan/infrascan/commit/4530ad2554c3b44c4fec85dfe3b2da10440593f6) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Expose types of state produced from graph scans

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

## 0.2.5

### Patch Changes

- [#69](https://github.com/infrascan/infrascan/pull/69) [`647a680`](https://github.com/infrascan/infrascan/commit/647a680af9efc08107a6f315a0d0aedb630559ec) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Add account prefix to region nodes to avoid cross account conflicts. Use common API for formatting nodes in EC2 to prevent orphaned VPC nodes.

- Updated dependencies [[`647a680`](https://github.com/infrascan/infrascan/commit/647a680af9efc08107a6f315a0d0aedb630559ec)]:
  - @infrascan/core@0.2.3

## 0.2.4

### Patch Changes

- [#67](https://github.com/infrascan/infrascan/pull/67) [`2941c7d`](https://github.com/infrascan/infrascan/commit/2941c7dfd5eecaec1a57483b0c2c34e7c5fba6a0) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Update EC2 scanner to correctly build the hierarchy between VPC, AZ, and subnets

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
