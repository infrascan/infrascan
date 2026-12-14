---
"@infrascan/mcp-tools": minor
---

Add `applyTranslations(graph, translations)`, which returns a copy of an informational graph with translations applied in order, and leaves the given graph as it is.

The one kind of translation so far, `reduce`, collapses the nodes an `@infrascan/node-reducer-plugin` rule matches into one node per parent. Each kind of translation is a member of the `GraphTranslation` union, told apart by `type`, so more kinds can follow.

Translations are plain JSON, with a rule's regex as its source text, so the same value can be a tool's input, a file's content or a database row. `GraphTranslationSchema` (zod) validates one, naming every problem: an unknown type, a rule with neither or both of `glob` and `regex`, a regex that does not compile, or a rule id that is not kebab-case. Its JSON Schema, which tools publish to models, declares that a rule needs exactly one of `glob` and `regex`.
