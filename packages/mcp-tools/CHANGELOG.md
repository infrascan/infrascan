# @infrascan/mcp-tools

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
