---
"@infrascan/aws": minor
---

Register the ACM and KMS scanners in `registerAwsScanners`, and re-export their types as `ACM` and `KMS`. `@infrascan/aws-acm-scanner` and `@infrascan/aws-kms-scanner` are now published with installable dependency ranges, so certificate and key inventory is included in a default AWS scan.
