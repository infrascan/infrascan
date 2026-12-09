import * as SQS from "@aws-sdk/client-sqs";
import type { ScannerDefinition } from "@infrascan/shared-types";

export type SQSFunctions =
  | "ListQueues"
  | "ListQueueTags"
  | "GetQueueAttributes";
const SQSScanner: ScannerDefinition<"SQS", typeof SQS, SQSFunctions> = {
  provider: "aws",
  service: "sqs",
  clientKey: "SQS",
  key: "SQS",
  callPerRegion: true,
  getters: [
    {
      fn: "ListQueues",
      parameters: [
        {
          // SQS only returns a NextToken when MaxResults is set, so without it ListQueues stops at 1,000 queues
          Key: "MaxResults",
          Value: 1000,
        },
      ],
      paginationToken: {
        request: "NextToken",
        response: "NextToken",
      },
    },
    {
      fn: "ListQueueTags",
      parameters: [
        {
          Key: "QueueUrl",
          Selector: "SQS|ListQueues|[]._result.QueueUrls[]",
        },
      ],
    },
    {
      fn: "GetQueueAttributes",
      parameters: [
        {
          Key: "QueueUrl",
          Selector: "SQS|ListQueues|[]._result.QueueUrls[]",
        },
        {
          Key: "AttributeNames",
          Value: ["All"],
        },
      ],
    },
  ],
};

export default SQSScanner;
