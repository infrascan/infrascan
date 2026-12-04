# @infrascan/mcp-tools

## 0.1.1

### Patch Changes

- [#197](https://github.com/infrascan/infrascan/pull/197) [`ea0ee552033a770fc37e277748b417eb7f493640`](https://github.com/infrascan/infrascan/commit/ea0ee552033a770fc37e277748b417eb7f493640) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Republish with real dependency ranges. Version 0.1.0 of each package was published with unresolved `workspace:^` specs, so it can't be installed from the registry (this also broke `npm i -g @infrascan/cli`).

## 0.1.0

### Minor Changes

- [#191](https://github.com/infrascan/infrascan/pull/191) [`fd55beb62e4eee455f4243b79c976cc7274bf9ca`](https://github.com/infrascan/infrascan/commit/fd55beb62e4eee455f4243b79c976cc7274bf9ca) Thanks [@lfarrel6](https://github.com/lfarrel6)! - New package: read-only MCP tools for querying an Infrascan informational graph (`search_nodes`, `get_nodes`, `list_vpc_resources`, `get_neighbouring_node_ids`, `get_available_categories`), via `createInfrascanMcpServer`, `registerTools` and `buildScanState`.
