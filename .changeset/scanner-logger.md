---
"@infrascan/shared-types": minor
"@infrascan/aws-api-gateway-scanner": minor
"@infrascan/aws-autoscaling-scanner": minor
"@infrascan/aws-cloudfront-scanner": minor
"@infrascan/aws-cloudwatch-logs-scanner": minor
"@infrascan/aws-dynamodb-scanner": minor
"@infrascan/aws-ec2-scanner": minor
"@infrascan/aws-ecs-scanner": minor
"@infrascan/aws-elastic-load-balancing-scanner": minor
"@infrascan/aws-eventbridge-scanner": minor
"@infrascan/aws-kinesis-scanner": minor
"@infrascan/aws-lambda-scanner": minor
"@infrascan/aws-rds-scanner": minor
"@infrascan/aws-route53-scanner": minor
"@infrascan/aws-s3-scanner": minor
"@infrascan/aws-sns-scanner": minor
"@infrascan/aws-sqs-scanner": minor
"@infrascan/aws-step-function-scanner": minor
---

Scanners accept an optional `logger` (the new `Logger` type from `@infrascan/shared-types`), which defaults to `console`. Each getter takes it as a fourth argument and `getEdges` as a second. Errors caught while scanning are now logged with `logger.warn` (retryable and unretryable AWS errors) and `logger.error` (unexpected errors) instead of `console.log`, so with the default logger they go to stderr rather than stdout.
