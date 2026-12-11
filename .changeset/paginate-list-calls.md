---
"@infrascan/shared-types": patch
"@infrascan/aws-autoscaling-scanner": patch
"@infrascan/aws-dynamodb-scanner": patch
"@infrascan/aws-ec2-scanner": patch
"@infrascan/aws-ecs-scanner": patch
"@infrascan/aws-elastic-load-balancing-scanner": patch
"@infrascan/aws-kms-scanner": patch
"@infrascan/aws-route53-scanner": patch
"@infrascan/aws-s3-scanner": patch
"@infrascan/aws-sns-scanner": patch
"@infrascan/aws-sqs-scanner": patch
"@infrascan/aws-step-function-scanner": patch
"@infrascan/cli": patch
---

Page through every list call, so large accounts are scanned in full, and ask for bigger pages so scans make fewer calls.

- DynamoDB `ListTables`, ECS `ListClusters`/`ListServices`/`ListTasks`, ELB `DescribeLoadBalancers`/`DescribeTargetGroups`/`DescribeListeners`/`DescribeRules`, Route 53 `ListHostedZonesByName`/`ListResourceRecordSets`, S3 `ListBuckets`, SNS `ListTopics`/`ListSubscriptionsByTopic` and SQS `ListQueues` now follow their pagination tokens instead of keeping only the first page.
- Bigger pages: EC2 `DescribeNetworkInterfaces` and `DescribeNatGateways` (10 → 1,000), Auto Scaling (50 → 100), KMS `ListKeys` (100 → 1,000) and `ListAliases` (50 → 100), Step Functions `ListStateMachines` (100 → 1,000).
- ECS: `ListServices` now pages 10 services at a time, as `DescribeServices` accepts no more than 10, and `DescribeServices`/`DescribeTasks` now pair each page's services and tasks with the right cluster, rather than misaligning them when a cluster had none.
- Scanner configs can page on several request fields at once with `paginationToken.extra`, as Route 53 requires.
