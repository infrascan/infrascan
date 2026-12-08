import type {
  ListOriginAccessControlsCommandInput,
  ListOriginAccessControlsCommandOutput,
  OriginAccessControlSummary,
} from "@aws-sdk/client-cloudfront";
import { evaluateSelector } from "@infrascan/core";
import type {
  TranslatedEntity,
  BaseState,
  State,
  WithCallContext,
} from "@infrascan/shared-types";

export interface OriginAccessControlState {
  id?: string;
  name?: string;
  /**
   * The type of origin the OAC signs requests for e.g. s3, mediastore, lambda
   */
  originType?: string;
  /**
   * Whether CloudFront signs origin requests: always, never or no-override
   */
  signingBehavior?: string;
  signingProtocol?: string;
}

export type CloudfrontOriginAccessControl =
  BaseState<ListOriginAccessControlsCommandInput> & {
    originAccessControl: OriginAccessControlState;
  };

/**
 * OACs aren't returned with an ARN, so their node ID is built from the account and OAC ID.
 * The edge builder uses the same function so distribution → OAC → bucket edges resolve.
 */
export function formatOriginAccessControlNodeId(
  account: string,
  originAccessControlId: string,
  partition: string = "aws",
): string {
  return `arn:${partition}:cloudfront::${account}:origin-access-control/${originAccessControlId}`;
}

export const CloudfrontOriginAccessControlEntity: TranslatedEntity<
  CloudfrontOriginAccessControl,
  State<
    ListOriginAccessControlsCommandOutput,
    ListOriginAccessControlsCommandInput
  >,
  WithCallContext<
    OriginAccessControlSummary,
    ListOriginAccessControlsCommandInput
  >
> = {
  version: "0.1.0",
  debugLabel: "cloudfront-origin-access-control",
  provider: "aws",
  command: "ListOriginAccessControls",
  category: "cloudfront",
  subcategory: "origin-access-control",
  nodeType: "cloudfront-origin-access-control",
  selector: "CloudFront|ListOriginAccessControls|[]",

  getState(state, context) {
    return evaluateSelector(
      context.account,
      context.region,
      CloudfrontOriginAccessControlEntity.selector,
      state,
    );
  },

  translate(val) {
    return (val._result?.OriginAccessControlList?.Items ?? []).map((oac) => ({
      ...oac,
      $metadata: val._metadata,
      $parameters: val._parameters,
    }));
  },

  components: {
    $metadata(val) {
      return {
        version: CloudfrontOriginAccessControlEntity.version,
        timestamp: val.$metadata.timestamp,
      };
    },

    $graph(val) {
      return {
        id: formatOriginAccessControlNodeId(
          val.$metadata.account,
          val.Id!,
          val.$metadata.partition,
        ),
        label: val.Name ?? val.Id!,
        nodeClass: "visual",
        nodeType: CloudfrontOriginAccessControlEntity.nodeType,
        parent: val.$metadata.account,
      };
    },

    $source(val) {
      return {
        command: CloudfrontOriginAccessControlEntity.command,
        parameters: val.$parameters,
      };
    },

    tenant(val) {
      return {
        tenantId: val.$metadata.account,
        provider: CloudfrontOriginAccessControlEntity.provider,
        partition: val.$metadata.partition,
      };
    },

    resource(val) {
      return {
        id: formatOriginAccessControlNodeId(
          val.$metadata.account,
          val.Id!,
          val.$metadata.partition,
        ),
        name: val.Name ?? val.Id!,
        category: CloudfrontOriginAccessControlEntity.category,
        subcategory: CloudfrontOriginAccessControlEntity.subcategory,
        description: val.Description || undefined,
      };
    },

    originAccessControl(val) {
      return {
        id: val.Id,
        name: val.Name,
        originType: val.OriginAccessControlOriginType,
        signingBehavior: val.SigningBehavior,
        signingProtocol: val.SigningProtocol,
      };
    },
  },
};
