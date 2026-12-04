---
"@infrascan/mcp-tools": patch
"@infrascan/aws-acm-scanner": patch
"@infrascan/aws-kms-scanner": patch
---

Republish with real dependency ranges. Version 0.1.0 of each package was published with unresolved `workspace:^` specs, so it can't be installed from the registry (this also broke `npm i -g @infrascan/cli`).
