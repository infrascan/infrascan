---
"@infrascan/aws-api-gateway-scanner": patch
"@infrascan/aws-autoscaling-scanner": patch
"@infrascan/aws-cloudwatch-logs-scanner": patch
"@infrascan/aws-ec2-scanner": patch
"@infrascan/aws-elastic-load-balancing-scanner": patch
"@infrascan/aws-eventbridge-scanner": patch
"@infrascan/aws-kinesis-scanner": patch
"@infrascan/aws-lambda-scanner": patch
"@infrascan/aws-rds-scanner": patch
"@infrascan/aws-step-function-scanner": patch
---

Regenerate getters from the fixed codegen templates. Paginated getters with resolved parameters now copy those parameters for each page, so every stored page records the pagination token it was actually requested with rather than the last page's token. Generated files now also share a single SDK import block; pagination fields consistently use bracket notation so awkwardly named tokens stay valid.
