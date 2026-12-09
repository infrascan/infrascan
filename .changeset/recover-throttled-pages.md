---
"@infrascan/core": patch
"@infrascan/sdk": patch
"@infrascan/cli": patch
"@infrascan/aws-acm-scanner": patch
"@infrascan/aws-api-gateway-scanner": patch
"@infrascan/aws-autoscaling-scanner": patch
"@infrascan/aws-cloudfront-scanner": patch
"@infrascan/aws-cloudwatch-logs-scanner": patch
"@infrascan/aws-dynamodb-scanner": patch
"@infrascan/aws-ec2-scanner": patch
"@infrascan/aws-ecs-scanner": patch
"@infrascan/aws-elastic-load-balancing-scanner": patch
"@infrascan/aws-elasticache-scanner": patch
"@infrascan/aws-eventbridge-scanner": patch
"@infrascan/aws-kinesis-scanner": patch
"@infrascan/aws-kms-scanner": patch
"@infrascan/aws-lambda-scanner": patch
"@infrascan/aws-rds-scanner": patch
"@infrascan/aws-route53-scanner": patch
"@infrascan/aws-s3-scanner": patch
"@infrascan/aws-sns-scanner": patch
"@infrascan/aws-sqs-scanner": patch
"@infrascan/aws-step-function-scanner": patch
---

Stop dropping the rest of a paginated listing when one call is still throttled after the AWS SDK's retries. Scanners now wait and try the call again (after 2s, 5s, then 10s) before giving up, using the new `withThrottleRecovery` helper in `@infrascan/core`, and IAM role scans do the same. When paging still stops partway, the scan logs that the getter's results are incomplete, rather than silently recording only the pages it got.
