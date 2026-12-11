---
"@infrascan/node-reducer-plugin": patch
"@infrascan/core": patch
---

Fix several node reducer bugs.

- Collapsing nodes without a parent no longer throws. Their collapsed node is named after the rule id alone.
- A rule whose matches all have children no longer throws.
- Overlapping rules for the same service no longer throw: the first rule collapses the nodes they share.
- Regex rules with the `g` or `y` flag no longer skip every other node.
- Collapsed edges keep their metadata, such as IAM role and statement, and their name. Edges between two collapsed nodes are dropped instead of becoming self-loops.
- A rule that matches a single node under a parent leaves it alone, instead of replacing it with a placeholder.

`Graph.removeNode` in `@infrascan/core` now also removes the node from its parent's `children`.
