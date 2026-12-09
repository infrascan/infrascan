---
"@infrascan/aws-route53-scanner": minor
---

Track which VPCs each Route 53 private hosted zone is associated with.

The scanner now calls `GetHostedZone` for each private hosted zone to read its VPC associations. Public zones are skipped, since they have none.

Hosted zones are added as informational `route53-hosted-zone` nodes, identified by their ARN. Each one reports its id, name, whether it is private, comment, record count and VPC associations (VPC id and region) on `hostedZone`.

Record nodes now report the hosted zone they are defined in on `route53.hostedZone`, including the zone's VPC associations when it is private.

Private hosted zones are linked to each associated VPC with a zone → VPC edge. Only VPCs found in the EC2 scan are linked, as a zone can be associated with VPCs in other accounts.
