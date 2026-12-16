# @infrascan/cli

## 0.23.0

### Minor Changes

- [#269](https://github.com/infrascan/infrascan/pull/269) [`2799d64c758c5707b37681eaa0fa748040c4a892`](https://github.com/infrascan/infrascan/commit/2799d64c758c5707b37681eaa0fa748040c4a892) Thanks [@lfarrel6](https://github.com/lfarrel6)! - `infrascan mcp` serves the view app. In a client that supports MCP Apps, ask the assistant to show an environment or a view and it draws the graph in the conversation, where you shape a view by clicking or by asking in words, and save it when you are done.

## 0.22.0

### Minor Changes

- [#266](https://github.com/infrascan/infrascan/pull/266) [`48e330c861b1d28e26ec4a44713d56dbf553569a`](https://github.com/infrascan/infrascan/commit/48e330c861b1d28e26ec4a44713d56dbf553569a) Thanks [@lfarrel6](https://github.com/lfarrel6)! - `infrascan render` now writes a page that draws the graph with `@infrascan/graph-renderer` instead of Cytoscape. The page is a single file holding the renderer, the styles and the AWS icons, so it no longer loads Cytoscape, the stylesheet or each icon from the network. The graph file format is unchanged, and existing `graph.json` files and snapshots render as before.

  The page no longer exposes a Cytoscape instance, and Cytoscape-format stylesheets are not read.

### Patch Changes

- Updated dependencies [[`30d4e59f1b3ba409d798947071a60b74cbd1af47`](https://github.com/infrascan/infrascan/commit/30d4e59f1b3ba409d798947071a60b74cbd1af47)]:
  - @infrascan/mcp-tools@0.6.0

## 0.21.0

### Minor Changes

- [#246](https://github.com/infrascan/infrascan/pull/246) [`2a085310a48b21c02f306fb662e480b515a4978d`](https://github.com/infrascan/infrascan/commit/2a085310a48b21c02f306fb662e480b515a4978d) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Serve views with `infrascan mcp`. A `views.json` in an environment's folder in the store defines views of its latest snapshot, such as one with noisy resources collapsed into a node by a `reduce` translation:

  ```json
  {
    "views": [
      {
        "name": "no-pr-previews",
        "description": "prod without per-PR preview stacks",
        "version": 1,
        "translations": [
          {
            "type": "reduce",
            "rule": {
              "id": "pr-previews",
              "service": "lambda",
              "glob": "arn:aws:lambda:*:*:function:pr-*"
            }
          }
        ]
      }
    ]
  }
  ```

  `list_graphs` lists each view after its snapshot, and every tool reads it through its `graph` argument. The file is read on every call, so an AI assistant that edits it sees its changes without a restart, and an invalid file is reported to the assistant with every problem.

- [#254](https://github.com/infrascan/infrascan/pull/254) [`92046b214f3ba1a7211e1e4e8186921d4cb3d6e1`](https://github.com/infrascan/infrascan/commit/92046b214f3ba1a7211e1e4e8186921d4cb3d6e1) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Breaking: the query tools' `graph` argument is now required, and says what kind of graph it names with `type`: `{ type: "snapshot", id }` for one scan, `{ type: "view", environment, name }` for a saved view at its latest version over the environment's latest snapshot, or `{ type: "pinned_view", id }` for one exact build of a view. Reading a view by name keeps working when the view is overwritten or the environment is scanned again, so the model no longer has to track view ids. A tool no longer falls back to the only snapshot when `graph` is left out. `ResolveState` now takes a `GraphSelector`, which `GraphSelectorSchema` validates.

- [#256](https://github.com/infrascan/infrascan/pull/256) [`dce9b4bcb43aac615cc0dfe23e915fe764eeb566`](https://github.com/infrascan/infrascan/commit/dce9b4bcb43aac615cc0dfe23e915fe764eeb566) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Add a `hide-isolated` translation, `{ "type": "hide-isolated" }`, which removes the resources connected to nothing: every node with no edges and no children, then every parent that leaves with neither, however deep, such as an emptied subnet and the VPC that held it. Every edge counts as a connection, including one to a security group or other informational node, so a resource linked only to its security group is kept.

  Breaking: `preview_view`, `fork_view` and `overwrite_view` report `effects`, one entry per translation in order and told apart by `type`, instead of `rules`. A `reduce` entry is the old rule entry with its `type`; a `hide-isolated` entry gives how many nodes it removed and up to 10 of their ids. Warnings name the translation they are about by its index, and say when hide-isolated removed nothing because an earlier one had already run, when it removed the nodes an earlier rule collapsed into, and when a rule collapsed nothing because the translations before it had removed its nodes.

- [#249](https://github.com/infrascan/infrascan/pull/249) [`1bdb84ed64cc85c3e1dbdb719aa7f15112e68ce8`](https://github.com/infrascan/infrascan/commit/1bdb84ed64cc85c3e1dbdb719aa7f15112e68ce8) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Add `preview_view`, so a model can iterate on a view the user describes before writing it. It tries translations on an environment's latest snapshot without saving them, or shows a saved view's translations, and reports node and edge counts before and after, the nodes each rule collapsed into, and a warning for each rule that collapsed nothing. Each rule is measured over the graph the rules before it left, so a rule whose nodes an earlier rule already collapsed is reported as such.

  `createInfrascanMcpServer(store, { views })` takes a `ViewStore`, whose `read(environment)` returns the environment's views, and serves them with `preview_view`. `withViews` now takes a `ViewStore` too. `registerPreviewView` registers the tool on your own server.

- [#257](https://github.com/infrascan/infrascan/pull/257) [`3da3c0e0c728fec015f975cc65e7fce91907510c`](https://github.com/infrascan/infrascan/commit/3da3c0e0c728fec015f975cc65e7fce91907510c) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Add a `remove` translation, `{ "type": "remove", "nodes": [...] }`, which removes up to 100 nodes by exact resource id, with their edges and every node inside them, such as a VPC's subnets and what they hold. Use it when the user names the resources to leave out of a view. Every id is looked up before anything is removed, so listing a node with one inside it is fine. An id listed twice is refused by the schema.

  An id the graph does not hold fails the translation. The error gives the translation's index, and for each missing id says why it is missing and what to pass instead:

  - an earlier `reduce` collapsed it: names the rule and the collapsed node's id;
  - an earlier `remove` or `hide-isolated` took it out;
  - it is a glob or regex: collapse those nodes with `reduce`, then remove the collapsed node;
  - it is a node's label, such as a VPC resource's short id: names the resource id;
  - otherwise, find the exact id with `search_infrastructure`.

  A saved view whose removed node a newer scan no longer has fails to build, with the usual message to fix it with `preview_view` and `overwrite_view`, rather than quietly showing more than the view says.

  The effect report gives a `remove` entry how many nodes it removed and up to 10 of their ids, and warns when that includes nodes inside the listed ones. `preview_view`'s description now says that translations given with a saved view's name replace its own, so the model passes the full list with its change.

- [#250](https://github.com/infrascan/infrascan/pull/250) [`c82f764184b5435ec309f7e4fa4bc88ae54ea35f`](https://github.com/infrascan/infrascan/commit/c82f764184b5435ec309f7e4fa4bc88ae54ea35f) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Let the model write views with `fork_view` and `overwrite_view`, instead of editing files. The user describes the view they want, the model tries rules with `preview_view`, then saves them. Views keep no history, so whether a change keeps the old view is the user's choice: `fork_view` saves a new view and changes no saved view, and `overwrite_view` replaces a saved view at its next version. Both write only view metadata, never cloud resources, and say so; both are annotated as reaching no outside system, and only `overwrite_view` as destructive. The view is built over the latest snapshot before it is saved, and saves run one at a time. Both respond with the view's new graph id.

  `ViewStore` gains `write(environment, views)`. With views, the server's instructions gain `VIEW_INSTRUCTIONS`, and `registerSaveViews` registers both tools on your own server. `infrascan mcp` writes `views.json`, atomically.

- [#251](https://github.com/infrascan/infrascan/pull/251) [`0e4e520219c13f6309c6893b4a2095f4694a7ffa`](https://github.com/infrascan/infrascan/commit/0e4e520219c13f6309c6893b4a2095f4694a7ffa) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Record the last snapshot each view was built over without an error, and at which version, in its `lastRendered`: `fork_view` and `overwrite_view` record it, and so does `preview_view` when it previews a saved view as it is. When a view cannot be built over a new snapshot, the error tells the model when it last was and to fix it with `preview_view` and `overwrite_view`.

  Reading a view through the query tools writes nothing, so they stay read-only. `preview_view` is now annotated as writing, but only view metadata: it destroys nothing, is idempotent and reaches no outside system, and its title and description say so.

  `serialisedUpdates(views)` runs read-change-write updates of a `ViewStore` one at a time. `registerPreviewView` and `registerSaveViews` take one.

### Patch Changes

- [#258](https://github.com/infrascan/infrascan/pull/258) [`ef757bbbf5e39dec3063a292072768b40b7ea63b`](https://github.com/infrascan/infrascan/commit/ef757bbbf5e39dec3063a292072768b40b7ea63b) Thanks [@lfarrel6](https://github.com/lfarrel6)! - `infrascan mcp` answers faster and uses less memory on large graphs, with the same responses: see the `@infrascan/mcp-tools` changes. The local store also reads each committed snapshot's manifest once, as a committed snapshot never changes: listing the store again reads each environment's snapshots folder, and only the manifests of snapshots it has not listed before. Snapshots added or deleted while the server runs are still picked up on the next call.

- Updated dependencies [[`ef757bbbf5e39dec3063a292072768b40b7ea63b`](https://github.com/infrascan/infrascan/commit/ef757bbbf5e39dec3063a292072768b40b7ea63b), [`763d14227e905f42e1f273b1f7f640ecd74e8c5a`](https://github.com/infrascan/infrascan/commit/763d14227e905f42e1f273b1f7f640ecd74e8c5a), [`92046b214f3ba1a7211e1e4e8186921d4cb3d6e1`](https://github.com/infrascan/infrascan/commit/92046b214f3ba1a7211e1e4e8186921d4cb3d6e1), [`30a058e136ed8dcbfb424c9c9a198580c9236a62`](https://github.com/infrascan/infrascan/commit/30a058e136ed8dcbfb424c9c9a198580c9236a62), [`2a085310a48b21c02f306fb662e480b515a4978d`](https://github.com/infrascan/infrascan/commit/2a085310a48b21c02f306fb662e480b515a4978d), [`dce9b4bcb43aac615cc0dfe23e915fe764eeb566`](https://github.com/infrascan/infrascan/commit/dce9b4bcb43aac615cc0dfe23e915fe764eeb566), [`1bdb84ed64cc85c3e1dbdb719aa7f15112e68ce8`](https://github.com/infrascan/infrascan/commit/1bdb84ed64cc85c3e1dbdb719aa7f15112e68ce8), [`3da3c0e0c728fec015f975cc65e7fce91907510c`](https://github.com/infrascan/infrascan/commit/3da3c0e0c728fec015f975cc65e7fce91907510c), [`c82f764184b5435ec309f7e4fa4bc88ae54ea35f`](https://github.com/infrascan/infrascan/commit/c82f764184b5435ec309f7e4fa4bc88ae54ea35f), [`ef757bbbf5e39dec3063a292072768b40b7ea63b`](https://github.com/infrascan/infrascan/commit/ef757bbbf5e39dec3063a292072768b40b7ea63b), [`ef757bbbf5e39dec3063a292072768b40b7ea63b`](https://github.com/infrascan/infrascan/commit/ef757bbbf5e39dec3063a292072768b40b7ea63b), [`4240d50c15ae37c33f944880cbb241566785073f`](https://github.com/infrascan/infrascan/commit/4240d50c15ae37c33f944880cbb241566785073f), [`597f82e846437467ef8c75d536523e2ae0cbc096`](https://github.com/infrascan/infrascan/commit/597f82e846437467ef8c75d536523e2ae0cbc096), [`0e4e520219c13f6309c6893b4a2095f4694a7ffa`](https://github.com/infrascan/infrascan/commit/0e4e520219c13f6309c6893b4a2095f4694a7ffa), [`3b4b03623c7190358d50bd197e4b80f4d23d881f`](https://github.com/infrascan/infrascan/commit/3b4b03623c7190358d50bd197e4b80f4d23d881f), [`597f82e846437467ef8c75d536523e2ae0cbc096`](https://github.com/infrascan/infrascan/commit/597f82e846437467ef8c75d536523e2ae0cbc096)]:
  - @infrascan/mcp-tools@0.5.0
  - @infrascan/sdk@0.10.1

## 0.20.2

### Patch Changes

- [#242](https://github.com/infrascan/infrascan/pull/242) [`b4c4f6f6d58447fdbb3ff6bc64b7b410ed3403a0`](https://github.com/infrascan/infrascan/commit/b4c4f6f6d58447fdbb3ff6bc64b7b410ed3403a0) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Require `@modelcontextprotocol/sdk` 1.29 or later, the version MCP Apps (`@modelcontextprotocol/ext-apps` 1.x) needs, so the tools can offer interactive views of the graph.

  **Breaking (`@infrascan/mcp-tools`):** the `@modelcontextprotocol/sdk` peer dependency is now `^1.29.0`. Servers on SDK 1.28 must upgrade it.

- Updated dependencies [[`b4c4f6f6d58447fdbb3ff6bc64b7b410ed3403a0`](https://github.com/infrascan/infrascan/commit/b4c4f6f6d58447fdbb3ff6bc64b7b410ed3403a0), [`9a0943b5a44d3b5f161c5587d86e992d787f1cc4`](https://github.com/infrascan/infrascan/commit/9a0943b5a44d3b5f161c5587d86e992d787f1cc4)]:
  - @infrascan/mcp-tools@0.4.0

## 0.20.1

### Patch Changes

- [#232](https://github.com/infrascan/infrascan/pull/232) [`8c38e79d584a565bf656496e694c605aaf13719d`](https://github.com/infrascan/infrascan/commit/8c38e79d584a565bf656496e694c605aaf13719d) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Page through every list call, so large accounts are scanned in full, and ask for bigger pages so scans make fewer calls.

  - DynamoDB `ListTables`, ECS `ListClusters`/`ListServices`/`ListTasks`, ELB `DescribeLoadBalancers`/`DescribeTargetGroups`/`DescribeListeners`/`DescribeRules`, Route 53 `ListHostedZonesByName`/`ListResourceRecordSets`, S3 `ListBuckets`, SNS `ListTopics`/`ListSubscriptionsByTopic` and SQS `ListQueues` now follow their pagination tokens instead of keeping only the first page.
  - Bigger pages: EC2 `DescribeNetworkInterfaces` and `DescribeNatGateways` (10 → 1,000), Auto Scaling (50 → 100), KMS `ListKeys` (100 → 1,000) and `ListAliases` (50 → 100), Step Functions `ListStateMachines` (100 → 1,000).
  - ECS: `ListServices` now pages 10 services at a time, as `DescribeServices` accepts no more than 10, and `DescribeServices`/`DescribeTasks` now pair each page's services and tasks with the right cluster, rather than misaligning them when a cluster had none.
  - Scanner configs can page on several request fields at once with `paginationToken.extra`, as Route 53 requires.

## 0.20.0

### Minor Changes

- [#235](https://github.com/infrascan/infrascan/pull/235) [`16c0dc04736145fd0356e7d5cb2421a0665e3149`](https://github.com/infrascan/infrascan/commit/16c0dc04736145fd0356e7d5cb2421a0665e3149) Thanks [@lfarrel6](https://github.com/lfarrel6)! - quickstart scans 3 services at a time by default, and takes `--service-parallelism <count>` to change how many. A slow service only holds up its own stream. The status line shows every service in progress, and a line is printed as each service finishes.

### Patch Changes

- Updated dependencies [[`6a5b27fe8c1371a07ffeb1f14408d8660282003a`](https://github.com/infrascan/infrascan/commit/6a5b27fe8c1371a07ffeb1f14408d8660282003a)]:
  - @infrascan/sdk@0.10.0
  - @infrascan/aws@0.9.3

## 0.19.1

### Patch Changes

- [#230](https://github.com/infrascan/infrascan/pull/230) [`4c24deb5222947681838941f5f81a70280f3624e`](https://github.com/infrascan/infrascan/commit/4c24deb5222947681838941f5f81a70280f3624e) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Fix the adaptive retry rate limiter never engaging, which left large scans hammering throttled APIs. The SDK built its retry strategy with a stale `@smithy/util-retry` (3.x). Its rate limiter can't recognise the throttling errors today's AWS clients report, so it never slowed calls down. The SDK now passes each client retry settings (adaptive, 5 attempts, as before), and the client builds its own strategy with the retry code it ships with. `AWS_RETRY_MODE` and `AWS_MAX_ATTEMPTS` now take effect.

  **Breaking:** a scanner's `getClient` third parameter is now `retryConfig: ClientRetryConfig`. It takes either retry settings (`{ retryMode, maxAttempts }`) or a strategy object, as before. Clients pass it through the new `resolveClientRetryOptions` helper from `@infrascan/core`, which returns options to spread into the client's constructor. `performScan`'s `opts.retryStrategy` is now `opts.retryConfig` and takes either form. Upgrade the SDK and every scanner together: a scanner built before this would treat the SDK's settings object as a strategy.

- [#231](https://github.com/infrascan/infrascan/pull/231) [`24c45e31b0bff56ec604ad160d30dad222743b00`](https://github.com/infrascan/infrascan/commit/24c45e31b0bff56ec604ad160d30dad222743b00) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Stop dropping the rest of a paginated listing when one call is still throttled after the AWS SDK's retries. Scanners now wait and try the call again (after 2s, 5s, then 10s) before giving up, using the new `withThrottleRecovery` helper in `@infrascan/core`, and IAM role scans do the same. When paging still stops partway, the scan logs that the getter's results are incomplete, rather than silently recording only the pages it got.

- Updated dependencies [[`4c24deb5222947681838941f5f81a70280f3624e`](https://github.com/infrascan/infrascan/commit/4c24deb5222947681838941f5f81a70280f3624e), [`24c45e31b0bff56ec604ad160d30dad222743b00`](https://github.com/infrascan/infrascan/commit/24c45e31b0bff56ec604ad160d30dad222743b00)]:
  - @infrascan/sdk@0.9.0
  - @infrascan/aws@0.9.2
  - @infrascan/mcp-tools@0.3.1

## 0.19.0

### Minor Changes

- [#225](https://github.com/infrascan/infrascan/pull/225) [`5a09de9735ae154520fbf6ac4945fe5323d34110`](https://github.com/infrascan/infrascan/commit/5a09de9735ae154520fbf6ac4945fe5323d34110) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Add an `env` command to manage the environments in the store: `env list` lists them, `env get <environment>` shows an environment's accounts and snapshots, and `env rm <environment>` deletes one, asking first when it holds snapshots unless `--yes` is passed. Each takes `--store`.

- [#226](https://github.com/infrascan/infrascan/pull/226) [`7ed08efc0ca56c12523b55e0cf79e8dd7f312efb`](https://github.com/infrascan/infrascan/commit/7ed08efc0ca56c12523b55e0cf79e8dd7f312efb) Thanks [@lfarrel6](https://github.com/lfarrel6)! - `quickstart --env <name>` now scans an environment already saved in the store with its saved accounts, instead of running through setup again. This works without a terminal, and `--region` replaces the saved regions for that run. Passing `--config` or a credential flag keeps the previous behaviour.

### Patch Changes

- [#229](https://github.com/infrascan/infrascan/pull/229) [`a8a92d4bf13a1abd4953a98b626f423b7edc6e25`](https://github.com/infrascan/infrascan/commit/a8a92d4bf13a1abd4953a98b626f423b7edc6e25) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Shorter, clearer help text for every command. Long help is split into paragraphs with examples, and lines no longer break inside paths like `~/.infrascan/store`.

## 0.18.0

### Minor Changes

- [#222](https://github.com/infrascan/infrascan/pull/222) [`47e76937bbc33980569b29a81175d3d21ba9a2de`](https://github.com/infrascan/infrascan/commit/47e76937bbc33980569b29a81175d3d21ba9a2de) Thanks [@lfarrel6](https://github.com/lfarrel6)! - `render --env <environment>` renders the newest snapshot of an environment in the store, so viewing a scan no longer needs the path to its `graph.json`. Like the other store commands it takes `--store` to read a store somewhere else. quickstart's next steps now suggest `render --env`.

### Patch Changes

- [#223](https://github.com/infrascan/infrascan/pull/223) [`02ec3e4de99e21a517abf910aef25db28d0355ba`](https://github.com/infrascan/infrascan/commit/02ec3e4de99e21a517abf910aef25db28d0355ba) Thanks [@lfarrel6](https://github.com/lfarrel6)! - The cytoscape serializer now drops edges whose source or target is not a node in its output (such as edges to informational nodes), so the graph it produces always loads in Cytoscape. `render` no longer filters edges itself.

- Updated dependencies [[`02ec3e4de99e21a517abf910aef25db28d0355ba`](https://github.com/infrascan/infrascan/commit/02ec3e4de99e21a517abf910aef25db28d0355ba)]:
  - @infrascan/cytoscape-serializer@0.3.5

## 0.17.1

### Patch Changes

- [#220](https://github.com/infrascan/infrascan/pull/220) [`a609261bf3f1466794c7d2fbc6dfeee252ab5b1a`](https://github.com/infrascan/infrascan/commit/a609261bf3f1466794c7d2fbc6dfeee252ab5b1a) Thanks [@lfarrel6](https://github.com/lfarrel6)! - `render` now drops edges whose source or target is not a node in the graph, so one dangling edge no longer stops the page from rendering.

## 0.17.0

### Minor Changes

- [#216](https://github.com/infrascan/infrascan/pull/216) [`7358e9469604442edbf22b2a854cba448f256621`](https://github.com/infrascan/infrascan/commit/7358e9469604442edbf22b2a854cba448f256621) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Add a `version` command that prints the installed CLI version.

## 0.16.0

### Minor Changes

- [#214](https://github.com/infrascan/infrascan/pull/214) [`a689d8369b294dd1ef6c1571d7082e233f53d390`](https://github.com/infrascan/infrascan/commit/a689d8369b294dd1ef6c1571d7082e233f53d390) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Keep scans in a local graph store, `~/.infrascan/store`: a directory of environments, each holding immutable snapshots with both graphs and a manifest. Every command that uses it takes `--store <path>` to use a store elsewhere.

  - `infrascan quickstart` saves every run into the store as a new snapshot of an environment, named with `--env`, prompted for (offering `default`), or `default` without a terminal. A new environment's accounts are saved in its `environment.json`; an existing environment is reused when it lists the same accounts and is never overwritten. The run reports the environment, snapshot id and graph paths.
  - `infrascan scan --env <name>` scans an environment saved in the store and writes a new snapshot of it. It can't be combined with `--config` or `--output`.
  - `infrascan mcp` serves the store, `~/.infrascan/store` by default or the one given with `--store`, so it needs no flags. New scans are served without restarting it. A `--store` path that doesn't exist, or isn't an Infrascan store, is refused at startup.
  - `scan --config` and `quickstart --config` also accept `{ "accounts": [...] }`, the format of `environment.json`.

  **Breaking:** `infrascan mcp --input` is removed: scan into the store with `quickstart` or `scan --env`, and point MCP clients at `infrascan mcp`. `infrascan quickstart -o` is removed, as its graph files now live in the snapshot, and quickstart no longer offers to save the environment to a config file.

## 0.15.0

### Minor Changes

- [#212](https://github.com/infrascan/infrascan/pull/212) [`732bf87e47f8ea5359d2c872521922cf5cfc100e`](https://github.com/infrascan/infrascan/commit/732bf87e47f8ea5359d2c872521922cf5cfc100e) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Serve graphs from a swappable `GraphStore` of immutable snapshots instead of one graph fixed at startup. `createInfrascanMcpServer` now takes a `GraphStore` (`list()` of `GraphRef` manifests, `get(id)` of an informational graph), asks it on every call and caches each snapshot's state by id. A new `list_graphs` tool lists each snapshot's id, environment, scan times and the accounts and regions scanned, and every query tool takes an optional `graph` argument naming the snapshot to read. Without one, a tool reads the only snapshot, or returns an error listing the ids when there are several.

  `infrascan mcp --input` serves its graph file as a store holding one snapshot, with an id made from the file's modification time, so a new scan written to the same path is served without restarting the server.

  `ScanMetadata` moves to `@infrascan/shared-types`; `@infrascan/sdk` still exports it.

  **Breaking (`@infrascan/mcp-tools`):** `createInfrascanMcpServer(state)` becomes `createInfrascanMcpServer(store)`, and `registerTools(server, state)` becomes `registerTools(server, resolveState)`: build the resolver for a store with `createStateResolver(store)`, and register `list_graphs` with `registerListGraphs(server, store)`. `buildServerInstructions(state)` is replaced by the fixed `SERVER_INSTRUCTIONS`, which no longer list accounts and regions: models get them from `list_graphs`.

### Patch Changes

- Updated dependencies [[`732bf87e47f8ea5359d2c872521922cf5cfc100e`](https://github.com/infrascan/infrascan/commit/732bf87e47f8ea5359d2c872521922cf5cfc100e)]:
  - @infrascan/mcp-tools@0.3.0
  - @infrascan/sdk@0.8.1

## 0.14.1

### Patch Changes

- Updated dependencies [[`e5c26d8db44d8d683b6eff3bde5c55e57c96fb83`](https://github.com/infrascan/infrascan/commit/e5c26d8db44d8d683b6eff3bde5c55e57c96fb83)]:
  - @infrascan/aws@0.9.0

## 0.14.0

### Minor Changes

- [#207](https://github.com/infrascan/infrascan/pull/207) [`4949620f08efaf6ccf09a96e50ef9d4d9f69c18f`](https://github.com/infrascan/infrascan/commit/4949620f08efaf6ccf09a96e50ef9d4d9f69c18f) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Tell models when to use the MCP tools. `createInfrascanMcpServer`, which `infrascan mcp` serves, now sends server instructions describing the graph as the user's own cloud infrastructure (a point-in-time scan), naming the providers, accounts and regions it covers and the questions the tools answer. They are exported as `buildServerInstructions` for servers that use `registerTools`. Tool descriptions now say they search the user's cloud resources, and every tool has a title and `idempotentHint` and `openWorldHint: false` annotations.

  **Breaking:** `search_nodes` is renamed `search_infrastructure` and `get_nodes` is renamed `get_infrastructure_entities`, so they no longer share names with general-purpose graph tools such as the reference memory server's. Update any client permission rules or prompts that name the old tools.

### Patch Changes

- Updated dependencies [[`4949620f08efaf6ccf09a96e50ef9d4d9f69c18f`](https://github.com/infrascan/infrascan/commit/4949620f08efaf6ccf09a96e50ef9d4d9f69c18f)]:
  - @infrascan/mcp-tools@0.2.0

## 0.13.1

### Patch Changes

- [#203](https://github.com/infrascan/infrascan/pull/203) [`5e0a91f4bb5952893699d1fbf37bcb6f009ab843`](https://github.com/infrascan/infrascan/commit/5e0a91f4bb5952893699d1fbf37bcb6f009ab843) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Stop passing the scan region to the `fromIni` and `fromNodeProviderChain` credential providers, so their region is inferred from the profile and environment defaults.

## 0.13.0

### Minor Changes

- [#201](https://github.com/infrascan/infrascan/pull/201) [`326bacd998cb760a9c13ed3adf892ea8e461cc0c`](https://github.com/infrascan/infrascan/commit/326bacd998cb760a9c13ed3adf892ea8e461cc0c) Thanks [@lfarrel6](https://github.com/lfarrel6)! - quickstart now ends with next steps: the `render` command to view the graph, the `mcp` command to serve the informational graph to an AI assistant, and how to add that MCP server to Claude Code (`claude mcp add`) and Claude Desktop (a `claude_desktop_config.json` snippet).

## 0.12.1

### Patch Changes

- Updated dependencies [[`15a5c2df53eb3a0608097fad20f19aabdabf36e4`](https://github.com/infrascan/infrascan/commit/15a5c2df53eb3a0608097fad20f19aabdabf36e4)]:
  - @infrascan/aws@0.8.0

## 0.12.0

### Minor Changes

- [#192](https://github.com/infrascan/infrascan/pull/192) [`4a335b07ff727736e629b9b9c90b25abf7271791`](https://github.com/infrascan/infrascan/commit/4a335b07ff727736e629b9b9c90b25abf7271791) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Add `infrascan mcp`, which serves the informational graph to AI assistants over the Model Context Protocol (stdio), using `@infrascan/mcp-tools`.

## 0.11.0

### Minor Changes

- [#188](https://github.com/infrascan/infrascan/pull/188) [`96aeadfd2cca1f25ca0fd60f1edee0d32edc9e16`](https://github.com/infrascan/infrascan/commit/96aeadfd2cca1f25ca0fd60f1edee0d32edc9e16) Thanks [@lfarrel6](https://github.com/lfarrel6)! - `infrascan graph --serializer informational` now writes `graph.informational.json` instead of overwriting the visual graph in `graph.json`, matching the file name quickstart uses.

## 0.10.1

### Patch Changes

- Updated dependencies [[`6370423b7eadd7e66ac2917f2d94dc4a2cf7e5ee`](https://github.com/infrascan/infrascan/commit/6370423b7eadd7e66ac2917f2d94dc4a2cf7e5ee)]:
  - @infrascan/aws@0.7.0

## 0.10.0

### Minor Changes

- [#177](https://github.com/infrascan/infrascan/pull/177) [`30ada0c42c082b06d260d34236eb3d63ccec2aa7`](https://github.com/infrascan/infrascan/commit/30ada0c42c082b06d260d34236eb3d63ccec2aa7) Thanks [@lfarrel6](https://github.com/lfarrel6)! - The scan config file is validated when it's loaded, by `scan -c` and `quickstart -c`. An unknown key, such as a misspelt `"regoins"` that used to be ignored (and so scanned every region), is now an error that names the key. Every problem in the file is reported at once, e.g. `Account 2, "regions[1]": Expected a region name`.

- [#176](https://github.com/infrascan/infrascan/pull/176) [`bd37e1f9f482ae983cfbd97bd3d4ce4a72d448d0`](https://github.com/infrascan/infrascan/commit/bd37e1f9f482ae983cfbd97bd3d4ce4a72d448d0) Thanks [@lfarrel6](https://github.com/lfarrel6)! - `infrascan quickstart -c <file>` scans every account in an environment file, in the same format as the scan config, and graphs them together. `--region` replaces the regions of every account, as in `scan`.

- [#178](https://github.com/infrascan/infrascan/pull/178) [`572732cddfc5cc4618f35c7f1b2cef522dd35c3d`](https://github.com/infrascan/infrascan/commit/572732cddfc5cc4618f35c7f1b2cef522dd35c3d) Thanks [@lfarrel6](https://github.com/lfarrel6)! - `infrascan quickstart` can build an environment of several accounts interactively. After each account it asks whether to add another, then offers to save the environment in the scan config format for `quickstart -c` and `scan -c`. The scan config accepts `"credentialSource": "env"` for accounts that use environment-variable credentials.

- [#175](https://github.com/infrascan/infrascan/pull/175) [`4d914872d521d6ac223dc6a686500b674a55cd4b`](https://github.com/infrascan/infrascan/commit/4d914872d521d6ac223dc6a686500b674a55cd4b) Thanks [@lfarrel6](https://github.com/lfarrel6)! - `infrascan quickstart` writes the graph files to the current directory, or to `--output` when given. The raw scan state and the scan log always go to a new temporary directory, whose path is printed at the end of the run.

- [#180](https://github.com/infrascan/infrascan/pull/180) [`8411d060aa188eb31784d6ef2c34d2d1e785f4c5`](https://github.com/infrascan/infrascan/commit/8411d060aa188eb31784d6ef2c34d2d1e785f4c5) Thanks [@lfarrel6](https://github.com/lfarrel6)! - `infrascan quickstart` needs a terminal unless it's given an environment file with `--config`, and exits with an error otherwise. Without a terminal (e.g. in CI), pass `--config`, or use `infrascan scan` and `infrascan graph`.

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
