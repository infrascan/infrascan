---
"@infrascan/aws-elastic-load-balancing-scanner": minor
---

Expose each load balancer's encryption-in-transit posture on its graph node. The scanner now calls `DescribeSSLPolicies`, and the load balancer entity joins the stored `DescribeListeners`, `DescribeTargetGroups` and `DescribeSSLPolicies` state onto each load balancer: the `loadBalancer` component gains `listeners` (port, protocol, SSL policy, certificate ARNs, ALPN policy, mutual TLS mode) and `targetGroups` (protocol, port, protocol version, target type — an HTTP target group means the hop to the targets is unencrypted), and a new shared `tls` component lists one endpoint per listener with its policy, the TLS protocol versions and cipher suites (ordered by priority) that policy allows, and its certificates. `tls.required` is true only when every listener is HTTPS/TLS or an HTTP listener that redirects to HTTPS. The entity version is bumped to 0.2.0.
