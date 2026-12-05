# @infrascan/aws-elasticache-scanner

## 0.1.0

### Minor Changes

- [#206](https://github.com/infrascan/infrascan/pull/206) [`2b3a78f7bf6fb2354bb36327a660d8081a4e6dbb`](https://github.com/infrascan/infrascan/commit/2b3a78f7bf6fb2354bb36327a660d8081a4e6dbb) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Add an ElastiCache scanner. It draws Valkey and Redis OSS replication groups, with their member cache clusters nested inside, standalone cache clusters (including Memcached) and serverless caches as visual nodes. Each records its engine, endpoints, encryption and network placement. Replication groups and standalone clusters are linked to the CloudWatch log groups they deliver logs to and the SNS topics they notify. It is not yet registered in `@infrascan/aws`: that follows once this package is published.
