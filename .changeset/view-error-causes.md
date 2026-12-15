---
"@infrascan/mcp-tools": patch
---

Say why a `reduce` rule collapsed nothing, rather than always that no two nodes it matches share a parent:

- no node has the rule's category: lists the categories;
- no node of the category has an id the glob or regex matches: when the glob would match if its `*` crossed a `/`, says that a glob `*` stops at each `/`;
- the nodes it matches are each alone under their parent: says how many it matches.
