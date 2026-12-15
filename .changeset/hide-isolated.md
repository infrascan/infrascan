---
"@infrascan/mcp-tools": minor
"@infrascan/cli": minor
---

Add a `hide-isolated` translation, `{ "type": "hide-isolated" }`, which removes the resources connected to nothing: every node with no edges and no children, then every parent that leaves with neither, however deep, such as an emptied subnet and the VPC that held it. Every edge counts as a connection, including one to a security group or other informational node, so a resource linked only to its security group is kept.

Breaking: `preview_view`, `fork_view` and `overwrite_view` report `effects`, one entry per translation in order and told apart by `type`, instead of `rules`. A `reduce` entry is the old rule entry with its `type`; a `hide-isolated` entry gives how many nodes it removed and up to 10 of their ids. Warnings name the translation they are about by its index, and say when hide-isolated removed nothing because an earlier one had already run, when it removed the nodes an earlier rule collapsed into, and when a rule collapsed nothing because the translations before it had removed its nodes.
