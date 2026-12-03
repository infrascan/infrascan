import type {
  CacheBehavior,
  DefaultCacheBehavior,
  DistributionSummary,
  ListDistributionsCommandInput,
  ListDistributionsCommandOutput,
  OriginGroup,
} from "@aws-sdk/client-cloudfront";
import { evaluateSelector } from "@infrascan/core";
import type {
  TranslatedEntity,
  BaseState,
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
}

export interface DistributionState {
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
  if (policies.includes("allow-all")) {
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

export const CloudfrontDistributionEntity: TranslatedEntity<
  CloudfrontDistribution,
  State<ListDistributionsCommandOutput, ListDistributionsCommandInput>,
  WithCallContext<DistributionSummary, ListDistributionsCommandInput>
> = {
  version: "0.2.0",
  debugLabel: "cloudfront",
  provider: "aws",
  command: "ListDistributions",
  category: "cloudfront",
  subcategory: "distribution",
  nodeType: "cloudfront-distribution",
  selector: "CloudFront|ListDistributions|[]",

  getState(state, context) {
    return evaluateSelector(
      context.account,
      context.region,
      CloudfrontDistributionEntity.selector,
      state,
    );
  },

  translate(val) {
    return (val._result.DistributionList?.Items ?? []).map((distribution) =>
      Object.assign(distribution, {
        $metadata: val._metadata,
        $parameters: val._parameters,
      }),
    );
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

    distribution(val) {
      return {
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
