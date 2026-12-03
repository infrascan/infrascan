import * as KMS from "@aws-sdk/client-kms";
import type { ScannerDefinition } from "@infrascan/shared-types";

export type KMSFunctions = "ListKeys" | "DescribeKey" | "ListAliases";

// GetKeyRotationStatus is deliberately absent: it errors on asymmetric keys.
const KMSScanner: ScannerDefinition<"KMS", typeof KMS, KMSFunctions> = {
  provider: "aws",
  service: "kms",
  clientKey: "KMS",
  key: "KMS",
  callPerRegion: true,
  getters: [
    {
      fn: "ListKeys",
      paginationToken: {
        request: "Marker",
        response: "NextMarker",
      },
    },
    {
      fn: "DescribeKey",
      parameters: [
        {
          Key: "KeyId",
          Selector: "KMS|ListKeys|[]._result.Keys[].KeyId",
        },
      ],
    },
    {
      fn: "ListAliases",
      paginationToken: {
        request: "Marker",
        response: "NextMarker",
      },
    },
  ],
};

export default KMSScanner;
