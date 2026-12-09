import type {
  CacheBehavior,
  DefaultCacheBehavior,
  DistributionConfig,
  DistributionSummary,
  GetDistributionConfigCommandInput,
  GetDistributionConfigCommandOutput,
  ListDistributionsCommandInput,
  ListDistributionsCommandOutput,
  ListTagsForResourceCommandInput,
  ListTagsForResourceCommandOutput,
  OriginGroup,
  Tag,
} from "@aws-sdk/client-cloudfront";
import { evaluateSelector, tryNormalizeDateEpoch } from "@infrascan/core";
import type {
  TranslatedEntity,
  BaseState,
  Serialized,
  State,
  TlsConfig,
  TlsEndpoint,
  WithCallContext,
} from "@infrascan/shared-types";

export interface DistributionViewerCertificate {
  /**
   * The minimum TLS version (security policy) the distribution accepts from viewers e.g. TLSv1.2_2021.
   * This is a floor: newer protocol versions are also accepted.
   */
  minimumProtocolVersion?: string;
  sslSupportMethod?: string;
  acmCertificateArn?: string;
  iamCertificateId?: string;
  cloudFrontDefaultCertificate?: boolean;
  certificateSource?: string;
}

export interface DistributionOrigin {
  id?: string;
  domainName?: string;
  /**
   * Only set for custom origins e.g. https-only, match-viewer, http-only
   */
  originProtocolPolicy?: string;
  /**
   * TLS versions CloudFront may use when connecting to a custom origin over HTTPS
   */
  originSslProtocols?: string[];
  httpsPort?: number;
  httpPort?: number;
  /**
   * How long CloudFront waits for a response from a custom origin, in seconds
   */
  originReadTimeout?: number;
  /**
   * How long CloudFront keeps an idle connection to a custom origin open, in seconds
   */
  originKeepaliveTimeout?: number;
  /**
   * The legacy origin access identity used to reach a private S3 origin, as `origin-access-identity/cloudfront/<id>`.
   * Unset when the S3 origin is public or uses an origin access control instead.
   */
  originAccessIdentity?: string;
  /**
   * The origin access control used to reach a private origin
   */
  originAccessControlId?: string;
  /**
   * The path prefix CloudFront adds to requests sent to the origin
   */
  originPath?: string;
  /**
   * Headers CloudFront adds to requests sent to the origin; often used as a shared secret to authenticate CloudFront
   */
  customHeaders?: { name?: string; value?: string }[];
  /**
   * How many times CloudFront tries to connect to the origin before failing over or erroring
   */
  connectionAttempts?: number;
  /**
   * How long CloudFront waits when connecting to the origin, in seconds
   */
  connectionTimeout?: number;
  originShield?: {
    enabled?: boolean;
    region?: string;
  };
  /**
   * Set when the origin is reached privately inside a VPC
   */
  vpcOrigin?: {
    vpcOriginId?: string;
    ownerAccountId?: string;
    originReadTimeout?: number;
    originKeepaliveTimeout?: number;
  };
}

export interface DistributionGeoRestriction {
  /**
   * none, allowlist or blocklist
   */
  restrictionType?: string;
  /**
   * ISO 3166-1 alpha-2 country codes the restriction type applies to
   */
  locations?: string[];
}

export interface DistributionCustomErrorResponse {
  errorCode?: number;
  responsePagePath?: string;
  responseCode?: string;
  errorCachingMinTtl?: number;
}

export interface DistributionLogging {
  enabled?: boolean;
  includeCookies?: boolean;
  bucket?: string;
  prefix?: string;
}

export interface DistributionState {
  /**
   * The distribution ID, as used by the CloudFront API and Terraform import
   */
  id?: string;
  /**
   * Whether the distribution is serving traffic
   */
  enabled?: boolean;
  /**
   * Deployed, or InProgress while a change is propagating to edge locations
   */
  status?: string;
  /**
   * When the distribution was last modified, as epoch milliseconds
   */
  lastModifiedTime?: number | null;
  /**
   * Whether this is a staging distribution used for continuous deployment
   */
  staging?: boolean;
  /**
   * The continuous deployment policy linking a production distribution to its staging distribution
   */
  continuousDeploymentPolicyId?: string;
  /**
   * Which edge locations serve traffic e.g. PriceClass_All, PriceClass_100
   */
  priceClass?: string;
  ipv6Enabled?: boolean;
  /**
   * Alternate domain names (CNAMEs), without the *.cloudfront.net domain
   */
  aliases?: string[];
  geoRestriction?: DistributionGeoRestriction;
  customErrorResponses?: DistributionCustomErrorResponse[];
  /**
   * The object returned for requests to the root URL
   */
  defaultRootObject?: string;
  /**
   * Where standard access logs are written. Only reported when GetDistributionConfig succeeds.
   */
  logging?: DistributionLogging;
  originGroups?: OriginGroup[];
  cacheBehaviours?: CacheBehavior[];
  defaultCacheBehaviour?: DefaultCacheBehavior;
  viewerCertificate?: DistributionViewerCertificate;
  httpVersion?: string;
  /**
   * The viewer protocol policy of the distribution's default cache behaviour
   */
  viewerProtocolPolicy?: string;
  origins?: DistributionOrigin[];
  webAclId?: string;
}

const SECURE_VIEWER_PROTOCOL_POLICIES = new Set([
  "https-only",
  "redirect-to-https",
]);

/**
 * Determine whether viewers are required to use HTTPS across every cache behaviour of a distribution.
 * Returns undefined when no behaviour reports a viewer protocol policy.
 */
function isViewerTlsRequired(
  distribution: Pick<
    DistributionSummary,
    "DefaultCacheBehavior" | "CacheBehaviors"
  >,
): boolean | undefined {
  const reportedPolicies: (string | undefined)[] = [
    distribution.DefaultCacheBehavior?.ViewerProtocolPolicy,
    ...(distribution.CacheBehaviors?.Items ?? []).map(
      (behaviour) => behaviour.ViewerProtocolPolicy,
    ),
  ];
  const policies = reportedPolicies.filter(
    (policy): policy is string => policy != null && policy !== "",
  );
  if (policies.length === 0) {
    return undefined;
  }
  const allowsAllViewers = policies.includes("allow-all");
  if (allowsAllViewers) {
    return false;
  }
  return policies.every((policy) => SECURE_VIEWER_PROTOCOL_POLICIES.has(policy))
    ? true
    : undefined;
}

export type CloudfrontDistribution =
  BaseState<ListDistributionsCommandInput> & {
    distribution: DistributionState;
  };

export type GraphState = CloudfrontDistribution;

/**
 * The fields of a distribution's config that ListDistributions doesn't return
 */
type DistributionConfigExtras = Pick<
  DistributionConfig,
  "DefaultRootObject" | "Logging" | "ContinuousDeploymentPolicyId"
>;

type DistributionsWithRelations = State<
  ListDistributionsCommandOutput,
  ListDistributionsCommandInput
> & {
  /**
   * Config from GetDistributionConfig, keyed by distribution ID
   */
  $configs?: Record<string, DistributionConfigExtras>;
  /**
   * Tags from ListTagsForResource, keyed by distribution ARN
   */
  $tags?: Record<string, Tag[]>;
};

type DistributionWithRelations = DistributionSummary & {
  $config?: DistributionConfigExtras;
  $tags?: Tag[];
};

export const CloudfrontDistributionEntity: TranslatedEntity<
  CloudfrontDistribution,
  DistributionsWithRelations,
  WithCallContext<DistributionWithRelations, ListDistributionsCommandInput>
> = {
  version: "0.3.0",
  debugLabel: "cloudfront",
  provider: "aws",
  command: "ListDistributions",
  category: "cloudfront",
  subcategory: "distribution",
  nodeType: "cloudfront-distribution",
  selector: "CloudFront|ListDistributions|[]",

  async getState(state, context) {
    const [distributionsState, configsState, tagsState] = await Promise.all([
      evaluateSelector<Serialized<DistributionsWithRelations>>(
        context.account,
        context.region,
        CloudfrontDistributionEntity.selector,
        state,
      ),
      evaluateSelector<
        Serialized<
          State<
            GetDistributionConfigCommandOutput,
            GetDistributionConfigCommandInput
          >
        >
      >(
        context.account,
        context.region,
        "CloudFront|GetDistributionConfig|[]",
        state,
      ),
      evaluateSelector<
        Serialized<
          State<
            ListTagsForResourceCommandOutput,
            ListTagsForResourceCommandInput
          >
        >
      >(
        context.account,
        context.region,
        "CloudFront|ListTagsForResource|[]",
        state,
      ),
    ]);

    const configs: Record<string, DistributionConfigExtras> = {};
    for (const configState of configsState ?? []) {
      const distributionId = configState._parameters?.Id;
      const config = configState._result?.DistributionConfig;
      if (distributionId != null && config != null) {
        configs[distributionId] = {
          DefaultRootObject: config.DefaultRootObject,
          Logging: config.Logging,
          ContinuousDeploymentPolicyId: config.ContinuousDeploymentPolicyId,
        };
      }
    }

    const tags: Record<string, Tag[]> = {};
    for (const tagState of tagsState ?? []) {
      const resourceArn = tagState._parameters?.Resource;
      if (resourceArn != null) {
        tags[resourceArn] = tagState._result?.Tags?.Items ?? [];
      }
    }

    return (distributionsState ?? []).map((distributionState) => ({
      ...distributionState,
      $configs: configs,
      $tags: tags,
    }));
  },

  translate(val) {
    return (val._result.DistributionList?.Items ?? []).map((distribution) => ({
      ...distribution,
      $metadata: val._metadata,
      $parameters: val._parameters,
      $config:
        distribution.Id != null ? val.$configs?.[distribution.Id] : undefined,
      $tags:
        distribution.ARN != null ? val.$tags?.[distribution.ARN] : undefined,
    }));
  },

  components: {
    $metadata(val) {
      return {
        version: CloudfrontDistributionEntity.version,
        timestamp: val.$metadata.timestamp,
      };
    },

    $graph(val) {
      return {
        id: val.ARN!,
        label: val.DomainName!,
        nodeClass: "visual",
        nodeType: CloudfrontDistributionEntity.nodeType,
        parent: val.$metadata.account,
      };
    },

    $source(val) {
      return {
        command: CloudfrontDistributionEntity.command,
        parameters: val.$parameters,
      };
    },

    dns(val) {
      const domains = [val.DomainName!];
      if (val.Aliases?.Items == null) {
        return { domains };
      }
      return {
        domains: domains.concat(val.Aliases.Items),
      };
    },

    tenant(val) {
      return {
        tenantId: val.$metadata.account,
        provider: CloudfrontDistributionEntity.provider,
        partition: val.$metadata.partition,
      };
    },

    resource(val) {
      return {
        id: val.ARN!,
        name: val.DomainName!,
        category: CloudfrontDistributionEntity.category,
        subcategory: CloudfrontDistributionEntity.subcategory,
        description: val.Comment,
      };
    },

    tags(val) {
      return (val.$tags ?? []).map((tag) => ({
        key: tag.Key,
        value: tag.Value,
      }));
    },

    distribution(val) {
      const geoRestriction = val.Restrictions?.GeoRestriction;
      return {
        id: val.Id || undefined,
        enabled: val.Enabled,
        status: val.Status || undefined,
        lastModifiedTime: tryNormalizeDateEpoch(val.LastModifiedTime),
        staging: val.Staging,
        continuousDeploymentPolicyId:
          val.$config?.ContinuousDeploymentPolicyId || undefined,
        priceClass: val.PriceClass || undefined,
        ipv6Enabled: val.IsIPV6Enabled,
        aliases: val.Aliases?.Items ?? [],
        geoRestriction:
          geoRestriction != null
            ? {
                restrictionType: geoRestriction.RestrictionType || undefined,
                locations: geoRestriction.Items ?? [],
              }
            : undefined,
        customErrorResponses: val.CustomErrorResponses?.Items?.map(
          (response) => ({
            errorCode: response.ErrorCode,
            responsePagePath: response.ResponsePagePath || undefined,
            responseCode: response.ResponseCode || undefined,
            errorCachingMinTtl: response.ErrorCachingMinTTL,
          }),
        ),
        defaultRootObject: val.$config?.DefaultRootObject || undefined,
        logging:
          val.$config?.Logging != null
            ? {
                enabled: val.$config.Logging.Enabled,
                includeCookies: val.$config.Logging.IncludeCookies,
                bucket: val.$config.Logging.Bucket || undefined,
                prefix: val.$config.Logging.Prefix || undefined,
              }
            : undefined,
        originGroups: val.OriginGroups?.Items,
        cacheBehaviours: val.CacheBehaviors?.Items,
        defaultCacheBehaviour: val.DefaultCacheBehavior,
        viewerCertificate:
          val.ViewerCertificate != null
            ? {
                minimumProtocolVersion:
                  val.ViewerCertificate.MinimumProtocolVersion,
                sslSupportMethod: val.ViewerCertificate.SSLSupportMethod,
                acmCertificateArn: val.ViewerCertificate.ACMCertificateArn,
                iamCertificateId: val.ViewerCertificate.IAMCertificateId,
                cloudFrontDefaultCertificate:
                  val.ViewerCertificate.CloudFrontDefaultCertificate,
                certificateSource: val.ViewerCertificate.CertificateSource,
              }
            : undefined,
        httpVersion: val.HttpVersion || undefined,
        viewerProtocolPolicy:
          val.DefaultCacheBehavior?.ViewerProtocolPolicy || undefined,
        origins: val.Origins?.Items?.map((origin) => ({
          id: origin.Id,
          domainName: origin.DomainName,
          originProtocolPolicy: origin.CustomOriginConfig?.OriginProtocolPolicy,
          originSslProtocols:
            origin.CustomOriginConfig?.OriginSslProtocols?.Items,
          httpsPort: origin.CustomOriginConfig?.HTTPSPort,
          httpPort: origin.CustomOriginConfig?.HTTPPort,
          originReadTimeout: origin.CustomOriginConfig?.OriginReadTimeout,
          originKeepaliveTimeout:
            origin.CustomOriginConfig?.OriginKeepaliveTimeout,
          originAccessIdentity:
            origin.S3OriginConfig?.OriginAccessIdentity || undefined,
          originAccessControlId: origin.OriginAccessControlId || undefined,
          originPath: origin.OriginPath || undefined,
          customHeaders: origin.CustomHeaders?.Items?.map((header) => ({
            name: header.HeaderName,
            value: header.HeaderValue,
          })),
          connectionAttempts: origin.ConnectionAttempts,
          connectionTimeout: origin.ConnectionTimeout,
          originShield:
            origin.OriginShield != null
              ? {
                  enabled: origin.OriginShield.Enabled,
                  region: origin.OriginShield.OriginShieldRegion || undefined,
                }
              : undefined,
          vpcOrigin:
            origin.VpcOriginConfig != null
              ? {
                  vpcOriginId: origin.VpcOriginConfig.VpcOriginId,
                  ownerAccountId:
                    origin.VpcOriginConfig.OwnerAccountId || undefined,
                  originReadTimeout: origin.VpcOriginConfig.OriginReadTimeout,
                  originKeepaliveTimeout:
                    origin.VpcOriginConfig.OriginKeepaliveTimeout,
                }
              : undefined,
        })),
        webAclId: val.WebACLId || undefined,
      };
    },

    tls(val): TlsConfig {
      const viewerCertificate = val.ViewerCertificate;
      const minimumProtocolVersion =
        viewerCertificate?.MinimumProtocolVersion || undefined;
      // The default *.cloudfront.net certificate is not reported as a certificate on the endpoint
      const customCertificate =
        viewerCertificate?.ACMCertificateArn ||
        viewerCertificate?.IAMCertificateId;
      const viewerEndpoint: TlsEndpoint = {
        port: 443,
        protocol: "HTTPS",
        policy: minimumProtocolVersion,
        minimumProtocolVersion,
        certificates: customCertificate ? [customCertificate] : undefined,
      };
      return {
        endpoints: [viewerEndpoint],
        required: isViewerTlsRequired(val),
      };
    },
  },
};
