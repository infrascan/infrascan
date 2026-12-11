import * as S3 from "@aws-sdk/client-s3";
import type { ScannerDefinition } from "@infrascan/shared-types";

export type S3Functions =
  | "ListBuckets"
  | "GetBucketTagging"
  | "GetBucketNotificationConfiguration"
  | "GetBucketWebsite"
  | "GetBucketAcl"
  | "GetBucketPolicy";

const S3Scanner: ScannerDefinition<"S3", typeof S3, S3Functions> = {
  provider: "aws",
  service: "s3",
  clientKey: "S3",
  key: "S3",
  skipClientBuilder: true,
  callPerRegion: false,
  getters: [
    {
      fn: "ListBuckets",
      parameters: [
        {
          // Setting MaxBuckets makes ListBuckets paginated: S3 only serves unpaginated requests for accounts at the default
          // quota of 10,000 buckets. 10,000 is the most it allows per page.
          Key: "MaxBuckets",
          Value: 10000,
        },
      ],
      paginationToken: {
        request: "ContinuationToken",
        response: "ContinuationToken",
      },
    },
    {
      fn: "GetBucketTagging",
      parameters: [
        {
          Key: "Bucket",
          Selector: "S3|ListBuckets|[]._result.Buckets[].Name",
        },
      ],
    },
    {
      fn: "GetBucketNotificationConfiguration",
      parameters: [
        {
          Key: "Bucket",
          Selector: "S3|ListBuckets|[]._result.Buckets[].Name",
        },
      ],
    },
    {
      fn: "GetBucketWebsite",
      parameters: [
        {
          Key: "Bucket",
          Selector: "S3|ListBuckets|[]._result.Buckets[].Name",
        },
      ],
    },
    {
      fn: "GetBucketAcl",
      parameters: [
        {
          Key: "Bucket",
          Selector: "S3|ListBuckets|[]._result.Buckets[].Name",
        },
      ],
    },
    {
      fn: "GetBucketPolicy",
      parameters: [
        {
          Key: "Bucket",
          Selector: "S3|ListBuckets|[]._result.Buckets[].Name",
        },
      ],
    },
  ],
  // Edge formatting is generic (as edges aren't tailored to the service to which they refer), so bucket names must be formatted here
  edges: [
    {
      state: "S3|GetBucketNotificationConfiguration|[]",
      from: "_parameters.Bucket | [`arn:aws:s3:::`,@] | join('',@)",
      to: "_result.TopicConfigurations | [].{target:TopicArn,name:Id}",
    },
    {
      state: "S3|GetBucketNotificationConfiguration|[]",
      from: "_parameters.Bucket | [`arn:aws:s3:::`,@] | join('',@)",
      to: "_result.QueueConfigurations | [].{target:QueueArn,name:Id}",
    },
    {
      state: "S3|GetBucketNotificationConfiguration|[]",
      from: "_parameters.Bucket | [`arn:aws:s3:::`,@] | join('',@)",
      to: "_result.LambdaFunctionConfigurations | [].{target:LambdaFunctionArn,name:Id}",
    },
  ],
};

export default S3Scanner;
