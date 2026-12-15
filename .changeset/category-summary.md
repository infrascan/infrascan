---
"@infrascan/mcp-tools": minor
---

Replace `get_available_categories` with `summarise_infrastructure`, which summarises a graph by category so a model can see what makes a graph noisy in one call before it writes a view. It responds with `{ nodes, isolated, categories: [{ category, count, isolated }] }`, largest category first. `count` is how many resources the category holds; `isolated` is how many of those are connected to nothing: the resources a `hide-isolated` translation would remove, emptied parents included. On a view, it summarises what the view leaves. It still gives the values of `search_infrastructure`'s category filter.

**Breaking:** `get_available_categories` is renamed `summarise_infrastructure`, and its `categories` are `{ category, count, isolated }` instead of category names. Prompts or clients that name the tool must use the new name.

The server instructions point to it as the first call when the user wants a view.
