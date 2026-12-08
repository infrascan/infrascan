import { mkdtempSync } from "fs";
import { env } from "process";
import { join } from "path";
import { tmpdir } from "os";
import t from "tap";
import { mockClient } from "aws-sdk-client-mock";
import { fromProcess } from "@aws-sdk/credential-providers";
import {
  ListBucketsCommand,
  GetBucketTaggingCommand,
  GetBucketNotificationConfigurationCommand,
  GetBucketWebsiteCommand,
  GetBucketAclCommand,
  GetBucketPolicyCommand,
} from "@aws-sdk/client-s3";
import { generateNodesFromEntity } from "@infrascan/core";
import buildFsConnector from "@infrascan/fs-connector";
import S3Scanner from ".";

const stateDirectoryPrefix = "infrascan-test-state-";
const baseDirectory =
  env.DEBUG_STATE != null
    ? stateDirectoryPrefix
    : join(tmpdir(), stateDirectoryPrefix);
const tmpDir = mkdtempSync(baseDirectory);
const connector = buildFsConnector(tmpDir);

t.test(
  "State is pulled correctly from RDS, and formatted as expected",
  async ({ equal, ok }) => {
    const testContext = {
      region: "us-east-1",
      account: "0".repeat(8),
    };
    const s3Client = S3Scanner.getClient(fromProcess(), testContext);

    const mockedS3Client = mockClient(s3Client);

    // Mock each of the functions used to pull state
    const bucketName = "test-bucket";
    const bucketArn = `arn:aws:s3:::${bucketName}`;
    mockedS3Client.on(ListBucketsCommand).resolves({
      Buckets: [
        {
          Name: bucketName,
        },
      ],
    });

    const tagKey = "test-key";
    const tagValue = "test-value";
    mockedS3Client.on(GetBucketTaggingCommand).resolves({
      TagSet: [
        {
          Key: tagKey,
          Value: tagValue,
        },
      ],
    });

    const sqsQueueArn = `arn:aws:sqs:${testContext.region}:${testContext.account}:queue:test-queue`;
    const snsTopicArn = `arn:aws:sns:${testContext.region}:${testContext.account}:topic:test-topic`;
    const lambdaFunctionArn = `arn:aws:lambda:${testContext.region}:${testContext.account}:function:test-function`;
    mockedS3Client.on(GetBucketNotificationConfigurationCommand).resolves({
      QueueConfigurations: [{ QueueArn: sqsQueueArn, Events: [] }],
      TopicConfigurations: [{ TopicArn: snsTopicArn, Events: [] }],
      LambdaFunctionConfigurations: [
        { LambdaFunctionArn: lambdaFunctionArn, Events: [] },
      ],
    });

    mockedS3Client.on(GetBucketWebsiteCommand).resolves({});

    mockedS3Client.on(GetBucketAclCommand).resolves({});

    const bucketPolicy = JSON.stringify({
      Version: "2012-10-17",
      Statement: [
        {
          Effect: "Allow",
          Principal: { Service: "cloudfront.amazonaws.com" },
          Action: "s3:GetObject",
          Resource: `${bucketArn}/*`,
        },
      ],
    });
    mockedS3Client.on(GetBucketPolicyCommand).resolves({
      Policy: bucketPolicy,
    });

    for (const scannerFn of S3Scanner.getters) {
      await scannerFn(s3Client, connector, testContext);
    }

    equal(mockedS3Client.commandCalls(ListBucketsCommand).length, 1);
    equal(mockedS3Client.commandCalls(GetBucketTaggingCommand).length, 1);
    equal(
      mockedS3Client.commandCalls(GetBucketNotificationConfigurationCommand)
        .length,
      1,
    );
    equal(mockedS3Client.commandCalls(GetBucketWebsiteCommand).length, 1);
    equal(mockedS3Client.commandCalls(GetBucketAclCommand).length, 1);
    equal(mockedS3Client.commandCalls(GetBucketPolicyCommand).length, 1);

    const edges = await S3Scanner.getEdges!(connector);
    equal(edges.length, 3);

    ok(
      edges.find(
        (edge) => edge.source === bucketArn && edge.target === snsTopicArn,
      ),
    );
    ok(
      edges.find(
        (edge) => edge.source === bucketArn && edge.target === sqsQueueArn,
      ),
    );
    ok(
      edges.find(
        (edge) =>
          edge.source === bucketArn && edge.target === lambdaFunctionArn,
      ),
    );

    for (const entity of S3Scanner.entities ?? []) {
      const nodeProducer = generateNodesFromEntity(
        connector,
        testContext,
        entity,
      );
      for await (const node of nodeProducer) {
        ok(node.$graph.id);
        ok(node.$graph.label);
        equal(node.$graph.parent, testContext.account);
        ok(node.$metadata.version);
        equal(node.tenant.tenantId, testContext.account);
        equal(node.tenant.provider, "aws");
        ok(node.location?.code);
        equal(node.$source?.command, entity.command);
        equal(node.resource.category, entity.category);
        equal(node.resource.subcategory, entity.subcategory);
        equal(node.$metadata.version, "0.2.0");
        equal(node.resource.policy, bucketPolicy);
      }
    }
  },
);

t.test("No Buckets returned from ListBucketsCommand", async ({ equal, ok }) => {
  const testContext = {
    region: "us-east-1",
    account: "0".repeat(8),
  };
  const s3Client = S3Scanner.getClient(fromProcess(), testContext);

  const mockedS3Client = mockClient(s3Client);

  // Mock each of the functions used to pull state
  mockedS3Client.on(ListBucketsCommand).resolves({
    Buckets: [],
  });

  for (const scannerFn of S3Scanner.getters) {
    await scannerFn(s3Client, connector, testContext);
  }

  equal(mockedS3Client.commandCalls(ListBucketsCommand).length, 1);
  equal(mockedS3Client.commandCalls(GetBucketTaggingCommand).length, 0);
  equal(
    mockedS3Client.commandCalls(GetBucketNotificationConfigurationCommand)
      .length,
    0,
  );
  equal(mockedS3Client.commandCalls(GetBucketWebsiteCommand).length, 0);
  equal(mockedS3Client.commandCalls(GetBucketAclCommand).length, 0);
  equal(mockedS3Client.commandCalls(GetBucketPolicyCommand).length, 0);

  const edges = await S3Scanner.getEdges!(connector);
  equal(edges.length, 0);
});

t.test(
  "Buckets without a bucket policy have no policy on their node",
  async ({ equal }) => {
    const policyConnector = buildFsConnector(mkdtempSync(baseDirectory));
    const testContext = {
      region: "us-east-1",
      account: "1".repeat(12),
    };
    const s3Client = S3Scanner.getClient(fromProcess(), testContext);
    const mockedS3Client = mockClient(s3Client);

    const withPolicy = "with-policy";
    const withoutPolicy = "without-policy";
    mockedS3Client.on(ListBucketsCommand).resolves({
      Buckets: [{ Name: withPolicy }, { Name: withoutPolicy }],
    });
    mockedS3Client.on(GetBucketTaggingCommand).resolves({ TagSet: [] });
    mockedS3Client.on(GetBucketNotificationConfigurationCommand).resolves({});
    mockedS3Client.on(GetBucketWebsiteCommand).resolves({});
    mockedS3Client.on(GetBucketAclCommand).resolves({});
    mockedS3Client
      .on(GetBucketPolicyCommand, { Bucket: withPolicy })
      .resolves({ Policy: "{}" });
    // The middleware maps NoSuchBucketPolicy to an empty response
    mockedS3Client
      .on(GetBucketPolicyCommand, { Bucket: withoutPolicy })
      .resolves({});

    for (const scannerFn of S3Scanner.getters) {
      await scannerFn(s3Client, policyConnector, testContext);
    }
    equal(mockedS3Client.commandCalls(GetBucketPolicyCommand).length, 2);

    const policies = new Map<string, string | undefined>();
    for (const entity of S3Scanner.entities ?? []) {
      for await (const node of generateNodesFromEntity(
        policyConnector,
        testContext,
        entity,
      )) {
        policies.set(node.resource.name, node.resource.policy);
      }
    }
    equal(policies.size, 2);
    equal(policies.get(withPolicy), "{}");
    equal(policies.get(withoutPolicy), undefined);
  },
);
