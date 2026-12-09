import {
  evaluateSelectorGlobally,
  formatEdge,
  formatS3NodeId,
} from "@infrascan/core";
import type {
  DistributionSummary,
  ListDistributionsCommandOutput,
} from "@aws-sdk/client-cloudfront";

import type {
  DescribeLoadBalancersOutput,
  LoadBalancer,
} from "@aws-sdk/client-elastic-load-balancing-v2";

import type {
  GetHostedZoneCommandInput,
  GetHostedZoneCommandOutput,
  ResourceRecordSet,
  ListResourceRecordSetsCommandOutput,
} from "@aws-sdk/client-route-53";

import type {
  ListSubscriptionsByTopicCommandOutput,
  Subscription,
} from "@aws-sdk/client-sns";

import type {
  GetBucketWebsiteCommandInput,
  GetBucketWebsiteOutput,
} from "@aws-sdk/client-s3";
import type { Connector, State, SelectedEdge } from "@infrascan/shared-types";
import { buildHostedZoneArn } from "./hosted-zone";

type RecordsByService = {
  cloudfront: ResourceRecordSet[];
  s3: ResourceRecordSet[];
  apiGateway: ResourceRecordSet[];
  elb: ResourceRecordSet[];
};

export async function aggregateRoute53RecordsByConnectedService(
  route53Records: ResourceRecordSet[],
): Promise<RecordsByService> {
  const aliasRecords = route53Records.filter(
    ({ Type, AliasTarget }) => Type === "A" && Boolean(AliasTarget),
  );

  const recordsByService: RecordsByService = {
    cloudfront: [],
    s3: [],
    apiGateway: [],
    elb: [],
  };

  aliasRecords.reduce((aliasRecordsMap, currentRecord) => {
    const domain = currentRecord.AliasTarget?.DNSName;
    if (domain == null) {
      return aliasRecordsMap;
    }

    const isCloudfrontDomain = domain.includes(".cloudfront.net.");
    const isElbDomain = domain.includes(".elb.amazonaws.com.");
    const isApiGatewayDomain = /\.execute-api\.\w+\.amazonaws.com\.$/.test(
      domain,
    );
    const isS3WebsiteDomain = /s3-website-\w+\.amazonaws.com\.$/.test(domain);
    if (isCloudfrontDomain) {
      aliasRecordsMap.cloudfront.push(currentRecord);
    } else if (isElbDomain) {
      aliasRecordsMap.elb.push(currentRecord);
    } else if (isApiGatewayDomain) {
      aliasRecordsMap.apiGateway.push(currentRecord);
    } else if (isS3WebsiteDomain) {
      aliasRecordsMap.s3.push(currentRecord);
    }
    return aliasRecordsMap;
  }, recordsByService);

  const standardDnsRecords = route53Records.filter(
    ({ Type, AliasTarget }) => Type === "CNAME" && AliasTarget == null,
  );

  for (const standardDnsRecord of standardDnsRecords) {
    const resourceRecords = standardDnsRecord.ResourceRecords;
    if (resourceRecords != null && resourceRecords.length > 0) {
      resourceRecords.forEach((resourceRecord) => {
        const target = resourceRecord.Value;
        if (target == null) {
          return;
        }
        const isCloudfrontTarget = target.includes(".cloudfront.net");
        const isElbTarget = target.includes(".elb.amazonaws.com");
        const isApiGatewayTarget = /\.execute-api\.\w+\.amazonaws.com$/.test(
          target,
        );
        const isS3WebsiteTarget = /s3-website-\w+\.amazonaws.com$/.test(target);
        if (isCloudfrontTarget) {
          recordsByService.cloudfront.push(standardDnsRecord);
        } else if (isElbTarget) {
          recordsByService.elb.push(standardDnsRecord);
        } else if (isApiGatewayTarget) {
          recordsByService.apiGateway.push(standardDnsRecord);
        } else if (isS3WebsiteTarget) {
          recordsByService.s3.push(standardDnsRecord);
        }
      });
    }
  }

  return recordsByService;
}

export async function resolveCloudfrontEdges(
  cloudfrontConnectedDomains: ResourceRecordSet[],
  stateConnector: Connector,
): Promise<SelectedEdge[]> {
  const cloudfrontState: State<ListDistributionsCommandOutput>[] =
    await evaluateSelectorGlobally(
      "CloudFront|ListDistributions|[]",
      stateConnector,
    );

  const cloudfrontRecords = cloudfrontState
    .flatMap(({ _result }) => _result?.DistributionList?.Items)
    .filter(
      (distributionSummary) => distributionSummary != null,
    ) as DistributionSummary[];

  return cloudfrontConnectedDomains
    .map(({ Name, AliasTarget, ResourceRecords }) => {
      const target = cloudfrontRecords.find(
        ({ DomainName }) =>
          DomainName != null &&
          (`${DomainName}.` === AliasTarget?.DNSName ||
            ResourceRecords?.find(({ Value }) => Value === DomainName)),
      );
      if (target?.ARN && Name) {
        return formatEdge(Name, { name: Name, target: target.ARN });
      }
      return null;
    })
    .filter((edge): edge is SelectedEdge => edge != null);
}

export async function resolveS3Edges(
  s3ConnectedDomains: ResourceRecordSet[],
  stateConnector: Connector,
): Promise<SelectedEdge[]> {
  const s3State: State<
    GetBucketWebsiteOutput[],
    GetBucketWebsiteCommandInput
  >[] = await evaluateSelectorGlobally(
    "S3|GetBucketWebsite|[]",
    stateConnector,
  );

  return s3ConnectedDomains
    .map(({ Name }) => {
      const s3Bucket = s3State.find(
        ({ _parameters }) => `${_parameters?.Bucket}.` === Name,
      );
      if (s3Bucket && Name && s3Bucket._parameters?.Bucket) {
        const formattedS3Arn = formatS3NodeId(s3Bucket._parameters.Bucket);
        return formatEdge(Name, { name: Name, target: formattedS3Arn });
      }
      return null;
    })
    .filter((edge): edge is SelectedEdge => edge != null);
}

export async function resolveElbEdges(
  elbConnectedDomains: ResourceRecordSet[],
  stateConnector: Connector,
): Promise<SelectedEdge[]> {
  const elbState: State<DescribeLoadBalancersOutput>[] =
    await evaluateSelectorGlobally(
      "ElasticLoadBalancingV2|DescribeLoadBalancers|[]",
      stateConnector,
    );

  const elbs = elbState
    .flatMap(({ _result }) => _result.LoadBalancers)
    .filter((lb) => Boolean(lb)) as LoadBalancer[];

  return elbConnectedDomains
    .map(({ Name, AliasTarget }) => {
      const loadBalancer = elbs.find(({ DNSName }) =>
        AliasTarget?.DNSName?.endsWith(`${DNSName}.`),
      );
      if (loadBalancer?.LoadBalancerArn && Name) {
        return formatEdge(Name, {
          name: Name,
          target: loadBalancer.LoadBalancerArn,
        });
      }
      return null;
    })
    .filter((edge): edge is SelectedEdge => edge != null);
}

export async function resolveSnsEdges(
  route53Records: ResourceRecordSet[],
  stateConnector: Connector,
): Promise<SelectedEdge[]> {
  const snsSubscriptionState: State<ListSubscriptionsByTopicCommandOutput>[] =
    await evaluateSelectorGlobally(
      "SNS|ListSubscriptionsByTopic|[]",
      stateConnector,
    );
  const snsSubscriptionInfo = snsSubscriptionState
    .flatMap(({ _result }) => _result.Subscriptions)
    .filter((subscriptions) => Boolean(subscriptions)) as Subscription[];

  const webhookSubscriptions = snsSubscriptionInfo.filter(({ Protocol }) =>
    Protocol?.startsWith("http"),
  );

  return webhookSubscriptions
    .flatMap(({ Endpoint, TopicArn, SubscriptionArn }) => {
      if (Endpoint && TopicArn) {
        const parsedUrl = new URL(Endpoint);
        const hostname = `${parsedUrl.host}.`;
        const targetRecord = route53Records.find(
          ({ Name }) => Name === hostname,
        );
        if (targetRecord?.Name && SubscriptionArn) {
          return formatEdge(TopicArn, {
            name: targetRecord.Name,
            target: SubscriptionArn,
          });
        }
      }
      return null;
    })
    .filter((edge): edge is SelectedEdge => edge != null);
}

/**
 * Private hosted zone -> VPC, for each VPC the zone is associated with.
 * Only VPCs that were scanned are linked, as associated VPCs can belong to other accounts.
 */
export async function resolveVpcAssociationEdges(
  stateConnector: Connector,
): Promise<SelectedEdge[]> {
  const hostedZoneState: State<
    GetHostedZoneCommandOutput,
    GetHostedZoneCommandInput
  >[] =
    (await evaluateSelectorGlobally(
      "Route53|GetHostedZone|[]",
      stateConnector,
    )) ?? [];
  const scannedVpcIds: (string | undefined)[] =
    (await evaluateSelectorGlobally(
      "EC2|DescribeVpcs|[]._result.Vpcs[].VpcId",
      stateConnector,
    )) ?? [];
  const vpcIds = new Set(scannedVpcIds);

  return hostedZoneState.flatMap(({ _result, _parameters, _metadata }) => {
    const zoneId = _result.HostedZone?.Id ?? _parameters?.Id;
    if (zoneId == null) {
      return [];
    }
    const zoneArn = buildHostedZoneArn(zoneId, _metadata);
    return (_result.VPCs ?? [])
      .filter((vpc) => vpc.VPCId != null && vpcIds.has(vpc.VPCId))
      .map((vpc) =>
        formatEdge(zoneArn, {
          name: _result.HostedZone?.Name ?? zoneId,
          target: vpc.VPCId!,
        }),
      );
  });
}

export async function getEdges(
  stateConnector: Connector,
): Promise<SelectedEdge[]> {
  const route53State: State<ListResourceRecordSetsCommandOutput>[] =
    await evaluateSelectorGlobally(
      "Route53|ListResourceRecordSets|[]",
      stateConnector,
    );

  const route53Records = route53State
    .flatMap(({ _result }) => _result.ResourceRecordSets)
    .filter((recordSet) => recordSet != null) as ResourceRecordSet[];

  const { cloudfront, s3, elb } =
    await aggregateRoute53RecordsByConnectedService(route53Records);
  const cloudfrontEdges = await resolveCloudfrontEdges(
    cloudfront,
    stateConnector,
  );
  const s3Edges = await resolveS3Edges(s3, stateConnector);
  const elbEdges = await resolveElbEdges(elb, stateConnector);
  const snsEdges = await resolveSnsEdges(route53Records, stateConnector);
  const vpcAssociationEdges = await resolveVpcAssociationEdges(stateConnector);

  return cloudfrontEdges
    .concat(s3Edges)
    .concat(elbEdges)
    .concat(snsEdges)
    .concat(vpcAssociationEdges);
}
