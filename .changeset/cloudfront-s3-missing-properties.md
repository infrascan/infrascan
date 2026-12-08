---
"@infrascan/aws-cloudfront-scanner": minor
"@infrascan/aws-s3-scanner": minor
---

Capture more CloudFront and S3 configuration.

CloudFront distributions now report their ID, enabled state, status, last modified time, staging flag, price class, IPv6 setting, aliases, geo restriction and custom error responses. Each origin now reports its origin access identity, origin access control, origin path, custom headers, connection attempts and timeout, Origin Shield, custom origin HTTP port and timeouts, and VPC origin. The scanner also calls `GetDistributionConfig` for the default root object, access logging and continuous deployment policy, and `ListTagsForResource` for tags.

Origin access controls are scanned with `ListOriginAccessControls` and added as `cloudfront-origin-access-control` nodes. S3 origins behind a scanned OAC are drawn as distribution → OAC → bucket. CloudFront → S3 edges are now only drawn to buckets that were scanned.

S3 buckets now report their bucket policy on `resource.policy`, from `GetBucketPolicy`. Buckets without a policy are left without one instead of logging an error.

`ListDistributions` and `ListOriginAccessControls` now page through every result, rather than stopping at the first page.
