---
"@infrascan/mcp-tools": minor
---

Find resources by id with `search_infrastructure`'s new `id` filter, matched exactly, by glob or by regex like `name`.

It matches the same id as the node reducer plugin's rules, so a pattern shows which nodes a rule would collapse before it is written. A glob `*` does not match across a `/`, so an ARN with slashes needs a pattern for each part, or a regex.
