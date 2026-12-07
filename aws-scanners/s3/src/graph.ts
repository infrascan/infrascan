import type {
  ListBucketsCommandInput,
  ListBucketsCommandOutput,
  GetBucketPolicyCommandInput,
  GetBucketPolicyCommandOutput,
  Bucket,
} from "@aws-sdk/client-s3";
import { evaluateSelector, tryNormalizeDateEpoch } from "@infrascan/core";
import {
  type TranslatedEntity,
  type BaseState,
  type State,
  type WithCallContext,
  type Serialized,
} from "@infrascan/shared-types";

/**
 * Bucket policies keyed by bucket name, attached to the ListBuckets state so each bucket can find its own
 */
type BucketPolicies = Record<string, string>;

type BucketsWithPolicies = State<
  ListBucketsCommandOutput,
  ListBucketsCommandInput
> & {
  $policies?: BucketPolicies;
};

type BucketWithPolicy = Bucket & {
  /**
   * The bucket policy document, as the JSON string returned by GetBucketPolicy
   */
  $policy?: string;
};

export type GraphState = BaseState<ListBucketsCommandInput>;
export const S3Entity: TranslatedEntity<
  BaseState<ListBucketsCommandInput>,
  BucketsWithPolicies,
  WithCallContext<BucketWithPolicy, ListBucketsCommandInput>
> = {
  version: "0.2.0",
  debugLabel: "s3-bucket",
  provider: "aws",
  command: "ListBuckets",
  category: "s3",
  subcategory: "bucket",
  nodeType: "s3-bucket",
  selector: "S3|ListBuckets|[]",

  async getState(state, context) {
    const [bucketsState, policiesState] = await Promise.all([
      evaluateSelector<Serialized<BucketsWithPolicies>>(
        context.account,
        context.region,
        S3Entity.selector,
        state,
      ),
      evaluateSelector<
        State<GetBucketPolicyCommandOutput, GetBucketPolicyCommandInput>
      >(context.account, context.region, "S3|GetBucketPolicy|[]", state),
    ]);

    const policies = (policiesState ?? []).reduce<BucketPolicies>(
      (acc, { _parameters, _result }) => {
        if (_parameters?.Bucket != null && _result?.Policy != null) {
          acc[_parameters.Bucket] = _result.Policy;
        }
        return acc;
      },
      {},
    );

    return (bucketsState ?? []).map((bucketState) => ({
      ...bucketState,
      $policies: policies,
    }));
  },

  translate(val) {
    return (val._result.Buckets ?? []).map((bucket) => ({
      ...bucket,
      $metadata: val._metadata,
      $parameters: val._parameters,
      $policy: bucket.Name != null ? val.$policies?.[bucket.Name] : undefined,
    }));
  },

  components: {
    $metadata(val) {
      return {
        version: S3Entity.version,
        timestamp: val.$metadata.timestamp,
      };
    },

    $graph(val) {
      return {
        id: `arn:aws:s3:::${val.Name!}`,
        label: val.Name!,
        nodeClass: "visual",
        nodeType: S3Entity.nodeType,
        parent: val.$metadata.account,
      };
    },

    $source(val) {
      return {
        command: S3Entity.command,
        parameters: val.$parameters,
      };
    },

    tenant(val) {
      return {
        tenantId: val.$metadata.account,
        provider: S3Entity.provider,
        partition: val.$metadata.partition,
      };
    },

    location(val) {
      return {
        code: val.$metadata.region,
      };
    },

    resource(val) {
      return {
        id: `arn:aws:s3:::${val.Name!}`,
        name: val.Name!,
        category: S3Entity.category,
        subcategory: S3Entity.subcategory,
        policy: val.$policy,
      };
    },

    audit(val) {
      return {
        createdAt: tryNormalizeDateEpoch(val.CreationDate),
      };
    },
  },
};
