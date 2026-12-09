---
"@infrascan/sdk": minor
"@infrascan/shared-types": minor
"@infrascan/core": minor
"@infrascan/cli": patch
"@infrascan/aws-acm-scanner": minor
"@infrascan/aws-api-gateway-scanner": minor
"@infrascan/aws-autoscaling-scanner": minor
"@infrascan/aws-cloudfront-scanner": minor
"@infrascan/aws-cloudwatch-logs-scanner": minor
"@infrascan/aws-dynamodb-scanner": minor
"@infrascan/aws-ec2-scanner": minor
"@infrascan/aws-ecs-scanner": minor
"@infrascan/aws-elastic-load-balancing-scanner": minor
"@infrascan/aws-elasticache-scanner": minor
"@infrascan/aws-eventbridge-scanner": minor
"@infrascan/aws-kinesis-scanner": minor
"@infrascan/aws-kms-scanner": minor
"@infrascan/aws-lambda-scanner": minor
"@infrascan/aws-rds-scanner": minor
"@infrascan/aws-route53-scanner": minor
"@infrascan/aws-s3-scanner": minor
"@infrascan/aws-sns-scanner": minor
"@infrascan/aws-sqs-scanner": minor
"@infrascan/aws-step-function-scanner": minor
---

Fix the adaptive retry rate limiter never engaging, which left large scans hammering throttled APIs. The SDK built its retry strategy with a stale `@smithy/util-retry` (3.x). Its rate limiter can't recognise the throttling errors today's AWS clients report, so it never slowed calls down. The SDK now passes each client retry settings (adaptive, 5 attempts, as before), and the client builds its own strategy with the retry code it ships with. `AWS_RETRY_MODE` and `AWS_MAX_ATTEMPTS` now take effect.

**Breaking:** a scanner's `getClient` third parameter is now `retryConfig: ClientRetryConfig`. It takes either retry settings (`{ retryMode, maxAttempts }`) or a strategy object, as before. Clients pass it through the new `resolveClientRetryOptions` helper from `@infrascan/core`, which returns options to spread into the client's constructor. `performScan`'s `opts.retryStrategy` is now `opts.retryConfig` and takes either form. Upgrade the SDK and every scanner together: a scanner built before this would treat the SDK's settings object as a strategy.
