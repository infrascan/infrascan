---
"@infrascan/sdk": patch
"@infrascan/shared-types": patch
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

Fix the adaptive retry rate limiter never engaging, which left large scans hammering throttled APIs. The SDK built its retry strategy with a stale `@smithy/util-retry` (3.x) whose rate limiter can't recognise the throttling errors today's AWS clients report, so it never slowed calls down. The SDK no longer builds a strategy object: each client is given `retryMode` and `maxAttempts` (adaptive and 5, as before) and builds its own strategy with the retry code it ships with. `AWS_RETRY_MODE` and `AWS_MAX_ATTEMPTS` now take effect. Scanners' `getClient` takes these settings as a new, optional fourth argument, `retryConfig`; scanners built before this ignore it and fall back to the AWS SDK's default retries.
