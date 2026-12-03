---
"@infrascan/aws-route53-scanner": minor
---

Surface CAA records on Route 53 record nodes. Each record now carries `route53.caa`, the CAA record set (name and values) that governs which certificate authorities may issue certificates for it: the set on the record's own name, or else the closest parent name in the same hosted zone.
