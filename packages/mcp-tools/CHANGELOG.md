# @infrascan/mcp-tools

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
