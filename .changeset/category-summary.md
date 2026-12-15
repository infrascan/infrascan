---
"@infrascan/mcp-tools": minor
---

`get_available_categories` now summarises a graph by category, so a model can see what makes a graph noisy in one call before it writes a view. It responds with `{ nodes, isolated, categories: [{ category, count, isolated }] }`, largest category first. `count` is how many resources the category holds; `isolated` is how many of those are connected to nothing: the resources a `hide-isolated` translation would remove, emptied parents included. On a view, it summarises what the view leaves.

**Breaking:** `categories` is a list of `{ category, count, isolated }` instead of category names.

The server instructions point to it as the first call when the user wants a view.
