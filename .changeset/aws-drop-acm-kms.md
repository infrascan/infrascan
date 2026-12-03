---
"@infrascan/aws": patch
---

Stop registering the ACM and KMS scanners in `registerAwsScanners`, and drop their type re-exports. They were added prematurely: `@infrascan/aws-acm-scanner` and `@infrascan/aws-kms-scanner` have not been published to the registry, so the previous release depended on packages that could not be installed.
