---
"@infrascan/cli": patch
---

Stop passing the scan region to the `fromIni` and `fromNodeProviderChain` credential providers, so their region is inferred from the profile and environment defaults.
