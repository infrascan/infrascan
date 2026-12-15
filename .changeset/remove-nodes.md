---
"@infrascan/mcp-tools": minor
"@infrascan/cli": minor
---

Add a `remove` translation, `{ "type": "remove", "nodes": [...] }`, which removes up to 100 nodes by exact resource id, with their edges and every node inside them, such as a VPC's subnets and what they hold. Use it when the user names the resources to leave out of a view. Every id is looked up before anything is removed, so listing a node with one inside it is fine. An id listed twice is refused by the schema.

An id the graph does not hold fails the translation. The error gives the translation's index, and for each missing id says why it is missing and what to pass instead:

- an earlier `reduce` collapsed it: names the rule and the collapsed node's id;
- an earlier `remove` or `hide-isolated` took it out;
- it is a glob or regex: collapse those nodes with `reduce`, then remove the collapsed node;
- it is a node's label, such as a VPC resource's short id: names the resource id;
- otherwise, find the exact id with `search_infrastructure`.

A saved view whose removed node a newer scan no longer has fails to build, with the usual message to fix it with `preview_view` and `overwrite_view`, rather than quietly showing more than the view says.

The effect report gives a `remove` entry how many nodes it removed and up to 10 of their ids, and warns when that includes nodes inside the listed ones. `preview_view`'s description now says that translations given with a saved view's name replace its own, so the model passes the full list with its change.
