---
"@infrascan/sdk": minor
---

`performScan` accepts a `logger` option, and `generateGraph` an optional fourth `opts` argument with `logger`. Both default to `console`, and the logger is passed to every scanner, so all log output from a scan or graph build can be captured or silenced without overriding `console`. The `Logger` type is re-exported from `@infrascan/sdk`.
