---
"@infrascan/aws": patch
---

Stop registering the ACM and KMS scanners in `registerAwsScanners`, and drop their type re-exports. Both scanners remain available as standalone packages (`@infrascan/aws-acm-scanner`, `@infrascan/aws-kms-scanner`) and can be registered individually.
