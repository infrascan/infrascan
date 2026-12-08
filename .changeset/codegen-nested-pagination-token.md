---
"@infrascan/shared-types": patch
---

A getter's `paginationToken.response` can now be a dotted path, for services that nest the next-page token in the response (e.g. CloudFront's `DistributionList.NextMarker`).
