# @infrascan/mcp-view-app

The [MCP App](https://github.com/modelcontextprotocol/ext-apps) that draws Infrascan graphs in a conversation. `infrascan mcp` serves it; an assistant shows it by calling the `show_view` tool of [`@infrascan/mcp-tools`](../mcp-tools).

The package holds one file, `app.html`: a single page with the app, [`@infrascan/graph-renderer`](../graph-renderer) and the AWS icons inside it. It loads nothing from the network, so it runs under a host's default content security policy.

```ts
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { createInfrascanMcpServer } from "@infrascan/mcp-tools";

const require = createRequire(import.meta.url);
const server = createInfrascanMcpServer(store, {
  views,
  app: {
    html: () =>
      readFile(require.resolve("@infrascan/mcp-view-app/app.html"), "utf8"),
  },
});
```

## What the user can do

By clicking:

- search, pan, zoom, switch theme and go full screen (where the host offers it)
- select a node to see what it is inside and what it connects to
- **Remove** the selected node from the view, with everything inside it
- **Collapse** the nodes like it into one node under each parent: every node of its category, or those whose names start the same way (`pr-142-api` offers `pr-*`)
- **Expand** a collapsed node
- **Hide unconnected** resources, **Undo**, **Reset**, or drop any one change from the list under the graph
- **Save** what they see as a new view, or replace the saved view they started from

In words: the box under the graph sends a request to the assistant, and so does the conversation itself. Either way the app has already told the assistant which environment, translations and selected node the user is looking at, so "collapse the queues too" or "drop this one" is enough. The assistant answers by calling `show_view` with the changed translations, which draws the changed graph.

Every click is a change to the view's translations, applied by the server (`load_view_graph`), so what is drawn is always what saving would save. A change the server refuses leaves the graph as it was and shows the reason.

## How it talks to the host and server

| Direction    | What                                                                                                                       |
| ------------ | -------------------------------------------------------------------------------------------------------------------------- |
| host → app   | `show_view`'s arguments (environment, view, translations), the theme and the display mode                                  |
| app → server | `load_view_graph` for the graph to draw; `fork_view` and `overwrite_view` to save                                          |
| app → model  | the environment, translations and selected node, each time they change; a message when the user asks for a change in words |

## Building

`pnpm build` bundles `src/main.ts` and writes `dist/app.html`. `src/edits.ts` holds the changes a click makes to the translations, with no page code, and is what `pnpm test` covers.

## Limits

- The page is about 650 kB, most of it the MCP Apps SDK and its schema library.
- Nodes carry only what is drawn and acted on (id, name, type, category), not each resource's full state: the assistant reads that with the query tools. Icon rules that depend on other fields, such as an ElastiCache cluster's engine, fall back to the type's icon.
- A view takes at most 20 translations, and one remove at most 100 nodes; the app gathers removed nodes into one translation and says when the limit is reached.

## License

[MPL-2.0](./LICENSE)
