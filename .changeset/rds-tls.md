---
"@infrascan/aws-rds-scanner": minor
---

Surface encryption in transit and at rest for RDS. Instances now report their `caCertificateIdentifier`, server `certificate` (CA identifier and expiry) and `storageEncrypted` flag under `rds.instance`, clusters report their server `certificate` under `rds.cluster` where RDS provides one, and proxies populate the shared `tls` component from `RequireTLS`.
