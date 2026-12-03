---
"@infrascan/aws-cloudfront-scanner": minor
---

Expose each CloudFront distribution's viewer and origin TLS settings on its graph node, using data already returned by `ListDistributions`. The `distribution` component now includes the viewer certificate (minimum protocol version, SSL support method, ACM/IAM certificate, default certificate flag and source), HTTP version, the default cache behaviour's viewer protocol policy, each origin's protocol policy, SSL protocols and HTTPS port, and the attached web ACL. Distributions also populate the shared `tls` component with a single HTTPS viewer endpoint on port 443, whose `required` flag reflects whether every cache behaviour forces HTTPS. The entity version is bumped to 0.2.0.
