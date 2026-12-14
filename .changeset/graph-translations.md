---
"@infrascan/mcp-tools": minor
---

Add `applyTranslations(graph, translations)`, which returns a copy of an informational graph with translations applied in order, and leaves the given graph as it is.

The one kind of translation so far, `collapse`, collapses the nodes an `@infrascan/node-reducer-plugin` rule matches into one node per parent. Each kind of translation is a member of the `GraphTranslation` union, told apart by `type`, so more kinds can follow. The plugin's rule types are re-exported.
