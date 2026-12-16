# @infrascan/mcp-tools

## 0.6.0

### Minor Changes

- [#267](https://github.com/infrascan/infrascan/pull/267) [`30d4e59f1b3ba409d798947071a60b74cbd1af47`](https://github.com/infrascan/infrascan/commit/30d4e59f1b3ba409d798947071a60b74cbd1af47) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Add `show_view`, which draws an environment's latest snapshot in the conversation in clients that support MCP Apps: whole, through a saved view, or through translations. In the drawn graph the user shapes a view by clicking, and saves it with `fork_view` or `overwrite_view`. In other clients it responds with the same report as `preview_view`.

  `createInfrascanMcpServer(store, { views, app })` takes the page of the app to draw with, and offers `show_view` only when given one. `registerViewApp` registers it on your own server, with `VIEW_APP_INSTRUCTIONS` for its instructions. `load_view_graph` is the app's own tool: it responds with the nodes and edges to draw.

## 0.5.0

### Minor Changes

- [#258](https://github.com/infrascan/infrascan/pull/258) [`ef757bbbf5e39dec3063a292072768b40b7ea63b`](https://github.com/infrascan/infrascan/commit/ef757bbbf5e39dec3063a292072768b40b7ea63b) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Keep less, and read less, between calls.

  - `createStateResolver` keeps the states of the 16 graphs last read, rather than every graph ever read: a view gets a new id with each change and each scan, so a long-running server kept every build of every view. `createStateResolver(store, { maxStates })` sets the number.
  - `withViews` keeps the graphs of the snapshots last read, so building a view, or its next version, no longer reads and parses its snapshot again, and a snapshot and its views share one graph. Reading a view reads only its own environment's views, so another environment's invalid views no longer fail it.
  - `fork_view` and `overwrite_view` refuse a name that does not suit them (taken, or not there to replace) before loading the snapshot and building the view, rather than after. When a save has both a wrong name and translations that cannot be applied, the error is now the one about the name.

- [#260](https://github.com/infrascan/infrascan/pull/260) [`763d14227e905f42e1f273b1f7f640ecd74e8c5a`](https://github.com/infrascan/infrascan/commit/763d14227e905f42e1f273b1f7f640ecd74e8c5a) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Replace `get_available_categories` with `summarise_infrastructure`, which summarises a graph by category so a model can see what makes a graph noisy in one call before it writes a view. It responds with `{ nodes, isolated, categories: [{ category, count, isolated }] }`, largest category first. `count` is how many resources the category holds; `isolated` is how many of those are connected to nothing: the resources a `hide-isolated` translation would remove, emptied parents included. On a view, it summarises what the view leaves. It still gives the values of `search_infrastructure`'s category filter.

  **Breaking:** `get_available_categories` is renamed `summarise_infrastructure`, and its `categories` are `{ category, count, isolated }` instead of category names. Prompts or clients that name the tool must use the new name.

  The server instructions point to it as the first call when the user wants a view.

- [#254](https://github.com/infrascan/infrascan/pull/254) [`92046b214f3ba1a7211e1e4e8186921d4cb3d6e1`](https://github.com/infrascan/infrascan/commit/92046b214f3ba1a7211e1e4e8186921d4cb3d6e1) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Breaking: the query tools' `graph` argument is now required, and says what kind of graph it names with `type`: `{ type: "snapshot", id }` for one scan, `{ type: "view", environment, name }` for a saved view at its latest version over the environment's latest snapshot, or `{ type: "pinned_view", id }` for one exact build of a view. Reading a view by name keeps working when the view is overwritten or the environment is scanned again, so the model no longer has to track view ids. A tool no longer falls back to the only snapshot when `graph` is left out. `ResolveState` now takes a `GraphSelector`, which `GraphSelectorSchema` validates.

- [#244](https://github.com/infrascan/infrascan/pull/244) [`30a058e136ed8dcbfb424c9c9a198580c9236a62`](https://github.com/infrascan/infrascan/commit/30a058e136ed8dcbfb424c9c9a198580c9236a62) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Add `applyTranslations(graph, translations)`, which returns a copy of an informational graph with translations applied in order, and leaves the given graph as it is.

  The one kind of translation so far, `reduce`, collapses the nodes an `@infrascan/node-reducer-plugin` rule matches into one node per parent. Each kind of translation is a member of the `GraphTranslation` union, told apart by `type`, so more kinds can follow.

  Translations are plain JSON, with a rule's regex as its source text, so the same value can be a tool's input, a file's content or a database row. `GraphTranslationSchema` (zod) validates one, naming every problem: an unknown type, a rule with neither or both of `glob` and `regex`, a regex that does not compile, or a rule id that is not kebab-case. Its JSON Schema, which tools publish to models, declares that a rule needs exactly one of `glob` and `regex`.

- [#246](https://github.com/infrascan/infrascan/pull/246) [`2a085310a48b21c02f306fb662e480b515a4978d`](https://github.com/infrascan/infrascan/commit/2a085310a48b21c02f306fb662e480b515a4978d) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Serve views of graphs with `withViews(store, loadViews)`. A view is a named list of translations, such as collapsing noisy resources, that an environment's latest snapshot is seen through. It has a description, and a `version` that counts its changes. `ViewSchema` validates a view as it is stored.

  Each view is listed after its snapshot as a graph of its own, with a readable id, `<snapshot id>~<name>@v<version>`, and with a new optional `view` field on `GraphRef` giving the view's name, version, description and snapshot. Every tool reads a view through its `graph` argument. With no `graph` argument, tools still read the only snapshot. `list_graphs` and the server instructions say what a view is and when to use its snapshot instead.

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

- [#258](https://github.com/infrascan/infrascan/pull/258) [`ef757bbbf5e39dec3063a292072768b40b7ea63b`](https://github.com/infrascan/infrascan/commit/ef757bbbf5e39dec3063a292072768b40b7ea63b) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Answer queries from indexes over the graph instead of copies and scans of it. The tools respond with the same text as before.

  **Breaking:** `ScanState` no longer has `deserializedGraph`, a second, deep-cloned copy of every node kept only to walk edges. It gains `neighbours`, the ids each node shares an edge with, and `nodesByType`. `buildScanState` copies no node, so a state costs little more memory than its graph, and still refuses a graph with two nodes of one id, a node listed before its parent, or an edge to a node it lacks.

  - `get_neighbouring_node_ids` walks `neighbours`.
  - `list_vpc_resources` reads each kind from `nodesByType`, and works out what a VPC's flow logs, Elastic IPs, transit gateways and prefix lists are matched against once per call, rather than once for every node tested.
  - `get_infrastructure_entities` looks ids up in an index built on a graph's first lookup, rather than scanning every node.
  - `search_infrastructure` parses a glob once per call, rather than once per node, and summarises only the page it returns.

- [#258](https://github.com/infrascan/infrascan/pull/258) [`ef757bbbf5e39dec3063a292072768b40b7ea63b`](https://github.com/infrascan/infrascan/commit/ef757bbbf5e39dec3063a292072768b40b7ea63b) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Build a view, and report what its translations did, in one pass over one build of the graph.

  `preview_view`, `fork_view` and `overwrite_view` used to rebuild and re-serialise the whole graph for every translation, deep cloning every node twice each time. The translations are now applied once, to one graph that shares its nodes' state with the snapshot, and the effect report is read from what each step took out and added. The reports, warnings and errors are the same.

  `applyTranslations` copies no node: the graph it returns holds the same node objects for the nodes no translation took out, so a view costs little memory beside its snapshot. Treat the graph given and the graph returned as read-only.

  `hide-isolated` counts each parent's children once and counts them down as it removes them, rather than listing a parent's remaining children after every removal, which cost the size of a region for each node removed from it.

- [#253](https://github.com/infrascan/infrascan/pull/253) [`4240d50c15ae37c33f944880cbb241566785073f`](https://github.com/infrascan/infrascan/commit/4240d50c15ae37c33f944880cbb241566785073f) Thanks [@lfarrel6](https://github.com/lfarrel6)! - `list_graphs` also responds with `environments`: each environment's name and the id of its latest snapshot. The view tools (`preview_view`, `fork_view` and `overwrite_view`) now require their `environment` argument, one of those environments, even when the store holds only one, so the model always says which environment a view is for.

- [#251](https://github.com/infrascan/infrascan/pull/251) [`0e4e520219c13f6309c6893b4a2095f4694a7ffa`](https://github.com/infrascan/infrascan/commit/0e4e520219c13f6309c6893b4a2095f4694a7ffa) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Record the last snapshot each view was built over without an error, and at which version, in its `lastRendered`: `fork_view` and `overwrite_view` record it, and so does `preview_view` when it previews a saved view as it is. When a view cannot be built over a new snapshot, the error tells the model when it last was and to fix it with `preview_view` and `overwrite_view`.

  Reading a view through the query tools writes nothing, so they stay read-only. `preview_view` is now annotated as writing, but only view metadata: it destroys nothing, is idempotent and reaches no outside system, and its title and description say so.

  `serialisedUpdates(views)` runs read-change-write updates of a `ViewStore` one at a time. `registerPreviewView` and `registerSaveViews` take one.

- [#255](https://github.com/infrascan/infrascan/pull/255) [`3b4b03623c7190358d50bd197e4b80f4d23d881f`](https://github.com/infrascan/infrascan/commit/3b4b03623c7190358d50bd197e4b80f4d23d881f) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Breaking: `fork_view` and `overwrite_view` respond with `graph`, the argument that reads the saved view by name (`{ type: "view", environment, name }`), and `pinned`, the argument that reads only the build just saved (`{ type: "pinned_view", id }`), instead of the view's `id`. The view instructions tell the model to read a view by name, so a view it has saved keeps working after it is overwritten or the environment is scanned again.

### Patch Changes

- [#259](https://github.com/infrascan/infrascan/pull/259) [`597f82e846437467ef8c75d536523e2ae0cbc096`](https://github.com/infrascan/infrascan/commit/597f82e846437467ef8c75d536523e2ae0cbc096) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Say why a `reduce` rule collapsed nothing, rather than always that no two nodes it matches share a parent:

  - no node has the rule's category: lists the categories;
  - no node of the category has an id the glob or regex matches: when the glob would match if its `*` crossed a `/`, says that a glob `*` stops at each `/`;
  - the nodes it matches are each alone under their parent: says how many it matches.

- [#259](https://github.com/infrascan/infrascan/pull/259) [`597f82e846437467ef8c75d536523e2ae0cbc096`](https://github.com/infrascan/infrascan/commit/597f82e846437467ef8c75d536523e2ae0cbc096) Thanks [@lfarrel6](https://github.com/lfarrel6)! - A query tool given a view of an environment that does not exist now says so and names the environments, as the view tools do, instead of answering that the environment "has no view named …" and that "its views are: none".

- Updated dependencies [[`ef757bbbf5e39dec3063a292072768b40b7ea63b`](https://github.com/infrascan/infrascan/commit/ef757bbbf5e39dec3063a292072768b40b7ea63b), [`ef757bbbf5e39dec3063a292072768b40b7ea63b`](https://github.com/infrascan/infrascan/commit/ef757bbbf5e39dec3063a292072768b40b7ea63b)]:
  - @infrascan/core@0.9.0
  - @infrascan/node-reducer-plugin@0.4.5

## 0.4.0

### Minor Changes

- [#242](https://github.com/infrascan/infrascan/pull/242) [`b4c4f6f6d58447fdbb3ff6bc64b7b410ed3403a0`](https://github.com/infrascan/infrascan/commit/b4c4f6f6d58447fdbb3ff6bc64b7b410ed3403a0) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Require `@modelcontextprotocol/sdk` 1.29 or later, the version MCP Apps (`@modelcontextprotocol/ext-apps` 1.x) needs, so the tools can offer interactive views of the graph.

  **Breaking (`@infrascan/mcp-tools`):** the `@modelcontextprotocol/sdk` peer dependency is now `^1.29.0`. Servers on SDK 1.28 must upgrade it.

- [#243](https://github.com/infrascan/infrascan/pull/243) [`9a0943b5a44d3b5f161c5587d86e992d787f1cc4`](https://github.com/infrascan/infrascan/commit/9a0943b5a44d3b5f161c5587d86e992d787f1cc4) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Find resources by id with `search_infrastructure`'s new `id` filter, matched exactly, by glob or by regex like `name`.

  It matches the same id as the node reducer plugin's rules, so a pattern shows which nodes a rule would collapse before it is written. A glob `*` does not match across a `/`, so an ARN with slashes needs a pattern for each part, or a regex.

## 0.3.1

### Patch Changes

- Updated dependencies [[`4c24deb5222947681838941f5f81a70280f3624e`](https://github.com/infrascan/infrascan/commit/4c24deb5222947681838941f5f81a70280f3624e), [`24c45e31b0bff56ec604ad160d30dad222743b00`](https://github.com/infrascan/infrascan/commit/24c45e31b0bff56ec604ad160d30dad222743b00)]:
  - @infrascan/shared-types@0.13.0
  - @infrascan/core@0.8.0

## 0.3.0

### Minor Changes

- [#212](https://github.com/infrascan/infrascan/pull/212) [`732bf87e47f8ea5359d2c872521922cf5cfc100e`](https://github.com/infrascan/infrascan/commit/732bf87e47f8ea5359d2c872521922cf5cfc100e) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Serve graphs from a swappable `GraphStore` of immutable snapshots instead of one graph fixed at startup. `createInfrascanMcpServer` now takes a `GraphStore` (`list()` of `GraphRef` manifests, `get(id)` of an informational graph), asks it on every call and caches each snapshot's state by id. A new `list_graphs` tool lists each snapshot's id, environment, scan times and the accounts and regions scanned, and every query tool takes an optional `graph` argument naming the snapshot to read. Without one, a tool reads the only snapshot, or returns an error listing the ids when there are several.

  `infrascan mcp --input` serves its graph file as a store holding one snapshot, with an id made from the file's modification time, so a new scan written to the same path is served without restarting the server.

  `ScanMetadata` moves to `@infrascan/shared-types`; `@infrascan/sdk` still exports it.

  **Breaking (`@infrascan/mcp-tools`):** `createInfrascanMcpServer(state)` becomes `createInfrascanMcpServer(store)`, and `registerTools(server, state)` becomes `registerTools(server, resolveState)`: build the resolver for a store with `createStateResolver(store)`, and register `list_graphs` with `registerListGraphs(server, store)`. `buildServerInstructions(state)` is replaced by the fixed `SERVER_INSTRUCTIONS`, which no longer list accounts and regions: models get them from `list_graphs`.

### Patch Changes

- Updated dependencies [[`732bf87e47f8ea5359d2c872521922cf5cfc100e`](https://github.com/infrascan/infrascan/commit/732bf87e47f8ea5359d2c872521922cf5cfc100e)]:
  - @infrascan/shared-types@0.12.0

## 0.2.0

### Minor Changes

- [#207](https://github.com/infrascan/infrascan/pull/207) [`4949620f08efaf6ccf09a96e50ef9d4d9f69c18f`](https://github.com/infrascan/infrascan/commit/4949620f08efaf6ccf09a96e50ef9d4d9f69c18f) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Tell models when to use the MCP tools. `createInfrascanMcpServer`, which `infrascan mcp` serves, now sends server instructions describing the graph as the user's own cloud infrastructure (a point-in-time scan), naming the providers, accounts and regions it covers and the questions the tools answer. They are exported as `buildServerInstructions` for servers that use `registerTools`. Tool descriptions now say they search the user's cloud resources, and every tool has a title and `idempotentHint` and `openWorldHint: false` annotations.

  **Breaking:** `search_nodes` is renamed `search_infrastructure` and `get_nodes` is renamed `get_infrastructure_entities`, so they no longer share names with general-purpose graph tools such as the reference memory server's. Update any client permission rules or prompts that name the old tools.

## 0.1.1

### Patch Changes

- [#197](https://github.com/infrascan/infrascan/pull/197) [`ea0ee552033a770fc37e277748b417eb7f493640`](https://github.com/infrascan/infrascan/commit/ea0ee552033a770fc37e277748b417eb7f493640) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Republish with real dependency ranges. Version 0.1.0 of each package was published with unresolved `workspace:^` specs, so it can't be installed from the registry (this also broke `npm i -g @infrascan/cli`).

## 0.1.0

### Minor Changes

- [#191](https://github.com/infrascan/infrascan/pull/191) [`fd55beb62e4eee455f4243b79c976cc7274bf9ca`](https://github.com/infrascan/infrascan/commit/fd55beb62e4eee455f4243b79c976cc7274bf9ca) Thanks [@lfarrel6](https://github.com/lfarrel6)! - New package: read-only MCP tools for querying an Infrascan informational graph (`search_nodes`, `get_nodes`, `list_vpc_resources`, `get_neighbouring_node_ids`, `get_available_categories`), via `createInfrascanMcpServer`, `registerTools` and `buildScanState`.
