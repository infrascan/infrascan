---
"@infrascan/mcp-tools": minor
---

Serve views of graphs with `withViews(store, loadViews)`. A view is a named list of translations, such as collapsing noisy resources, that an environment's latest snapshot is seen through. It has a description, and a `version` that counts its changes. `ViewSchema` validates a view as it is stored.

Each view is listed after its snapshot as a graph of its own, with a readable id, `<snapshot id>~<name>@v<version>`, and with a new optional `view` field on `GraphRef` giving the view's name, version, description and snapshot. Every tool reads a view through its `graph` argument. With no `graph` argument, tools still read the only snapshot. `list_graphs` and the server instructions say what a view is and when to use its snapshot instead.
