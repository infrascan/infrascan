import * as Cloudfront from "@aws-sdk/client-cloudfront";
import type { ScannerDefinition } from "@infrascan/shared-types";

export type CloudfrontFunctions =
  | "ListDistributions"
  | "GetDistributionConfig"
  | "ListTagsForResource"
  | "ListOriginAccessControls";

const CloudfrontScanner: ScannerDefinition<
  "CloudFront",
  typeof Cloudfront,
  CloudfrontFunctions
> = {
  provider: "aws",
  service: "cloudfront",
  clientKey: "CloudFront",
  key: "CloudFront",
  callPerRegion: false,
  getters: [
    {
      fn: "ListDistributions",
      paginationToken: {
        request: "Marker",
        response: "DistributionList.NextMarker",
      },
    },
    {
      fn: "GetDistributionConfig",
      parameters: [
        {
          Key: "Id",
          Selector:
            "CloudFront|ListDistributions|[]._result.DistributionList.Items[].Id",
        },
      ],
    },
    {
      fn: "ListTagsForResource",
      parameters: [
        {
          Key: "Resource",
          Selector:
            "CloudFront|ListDistributions|[]._result.DistributionList.Items[].ARN",
        },
      ],
    },
    {
      fn: "ListOriginAccessControls",
      paginationToken: {
        request: "Marker",
        response: "OriginAccessControlList.NextMarker",
      },
    },
  ],
};

export default CloudfrontScanner;
