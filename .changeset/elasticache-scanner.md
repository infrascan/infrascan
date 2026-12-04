---
"@infrascan/aws-elasticache-scanner": minor
"@infrascan/aws": minor
---

Add an ElastiCache scanner, registered in `@infrascan/aws`. It draws Valkey and Redis OSS replication groups, with their member cache clusters nested inside, standalone cache clusters (including Memcached) and serverless caches as visual nodes. Each records its engine, endpoints, encryption and network placement. Replication groups and standalone clusters are linked to the CloudWatch log groups they deliver logs to and the SNS topics they notify.
