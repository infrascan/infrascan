import * as DynamoDB from "@aws-sdk/client-dynamodb";
import type { ScannerDefinition } from "@infrascan/shared-types";

export type DynamoDBFunctions = "ListTables" | "DescribeTable";
const DynamoDBScanner: ScannerDefinition<
  "DynamoDB",
  typeof DynamoDB,
  DynamoDBFunctions
> = {
  provider: "aws",
  service: "dynamodb",
  clientKey: "DynamoDB",
  key: "DynamoDB",
  callPerRegion: true,
  getters: [
    {
      fn: "ListTables",
      paginationToken: {
        request: "ExclusiveStartTableName",
        response: "LastEvaluatedTableName",
      },
    },
    {
      fn: "DescribeTable",
      parameters: [
        {
          Key: "TableName",
          Selector: "DynamoDB|ListTables|[]._result.TableNames[]",
        },
      ],
    },
  ],
};

export default DynamoDBScanner;
