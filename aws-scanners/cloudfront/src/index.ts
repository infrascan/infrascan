import { CloudFrontClient } from "@aws-sdk/client-cloudfront";
import type { ServiceModule } from "@infrascan/shared-types";
import { getClient } from "./generated/client";
import {
  ListDistributions,
  GetDistributionConfig,
  ListTagsForResource,
  ListOriginAccessControls,
} from "./generated/getters";
import { CloudfrontDistributionEntity } from "./graph";
import { CloudfrontOriginAccessControlEntity } from "./origin-access-control";
import { getEdges } from "./edges";

const CloudFrontScanner: ServiceModule<CloudFrontClient, "aws"> = {
  provider: "aws",
  service: "cloudfront",
  key: "CloudFront",
  getClient,
  callPerRegion: false,
  getters: [
    ListDistributions,
    GetDistributionConfig,
    ListTagsForResource,
    ListOriginAccessControls,
  ],
  getEdges,
  entities: [CloudfrontDistributionEntity, CloudfrontOriginAccessControlEntity],
};

export type {
  OriginGroup,
  CacheBehavior,
  DefaultCacheBehavior,
} from "@aws-sdk/client-cloudfront";
export type {
  GraphState,
  DistributionState,
  DistributionOrigin,
  DistributionGeoRestriction,
  DistributionCustomErrorResponse,
  DistributionLogging,
} from "./graph";
export type {
  CloudfrontOriginAccessControl,
  OriginAccessControlState,
} from "./origin-access-control";
export { formatOriginAccessControlNodeId } from "./origin-access-control";
export default CloudFrontScanner;
