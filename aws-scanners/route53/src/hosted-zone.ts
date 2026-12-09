import type {
  GetHostedZoneCommandInput,
  GetHostedZoneCommandOutput,
  HostedZone,
  ListHostedZonesByNameCommandInput,
  ListHostedZonesByNameCommandOutput,
} from "@aws-sdk/client-route-53";
import { evaluateSelector } from "@infrascan/core";
import type {
  BaseState,
  CommandCallMetadata,
  Connector,
  Serialized,
  State,
  TranslatedEntity,
  WithCallContext,
} from "@infrascan/shared-types";

const DEFAULT_PARTITION = "aws";

/**
 * A VPC that a private hosted zone is associated with. Records in the zone can only be resolved from within its
 * associated VPCs.
 */
export interface VpcAssociation {
  vpcId: string;
  /**
   * The region the VPC is in, which can differ from the region the scan ran in
   */
  region?: string;
}

export interface HostedZoneDetails {
  id: string;
  name?: string;
  privateZone: boolean;
  comment?: string;
  recordCount?: number;
  /**
   * The VPCs a private hosted zone is associated with. Always empty for public hosted zones.
   */
  vpcAssociations: VpcAssociation[];
}

export interface HostedZoneState
  extends BaseState<ListHostedZonesByNameCommandInput> {
  hostedZone: HostedZoneDetails;
}

type HostedZonesPage = Serialized<
  State<ListHostedZonesByNameCommandOutput, ListHostedZonesByNameCommandInput>
>;

type GetHostedZoneState = Serialized<
  State<GetHostedZoneCommandOutput, GetHostedZoneCommandInput>
>;

/**
 * ListHostedZonesByName state joined with each private zone's VPC associations, keyed by normalized zone id
 */
type HostedZonesPageWithVpcs = State<
  ListHostedZonesByNameCommandOutput,
  ListHostedZonesByNameCommandInput
> & {
  _vpcAssociations: Record<string, VpcAssociation[]>;
};

type HostedZoneWithContext = WithCallContext<
  HostedZone,
  ListHostedZonesByNameCommandInput
> & {
  $vpcAssociations: VpcAssociation[];
};

/**
 * Hosted zone ids are returned as `/hostedzone/<id>` by most calls, but are accepted as either form.
 * Strip the prefix so ids from different calls can be compared.
 */
export function normalizeHostedZoneId(id: string): string {
  return id.replace(/^\/?hostedzone\//, "");
}

/**
 * Hosted zone ARNs take the form `arn:<partition>:route53:::hostedzone/<id>`.
 * @see https://docs.aws.amazon.com/service-authorization/latest/reference/list_amazonroute53.html#amazonroute53-resources-for-iam-policies
 */
export function buildHostedZoneArn(
  id: string,
  metadata: Pick<CommandCallMetadata, "partition">,
): string {
  return `arn:${
    metadata.partition ?? DEFAULT_PARTITION
  }:route53:::hostedzone/${normalizeHostedZoneId(id)}`;
}

/**
 * Collect the VPC associations of every private hosted zone from the GetHostedZone state, keyed by normalized zone id
 */
export function getVpcAssociationsByZone(
  getHostedZoneState: GetHostedZoneState[],
): Record<string, VpcAssociation[]> {
  const associationsByZone: Record<string, VpcAssociation[]> = {};
  for (const zoneState of getHostedZoneState) {
    const zoneId =
      zoneState._result?.HostedZone?.Id ?? zoneState._parameters?.Id;
    if (zoneId != null) {
      associationsByZone[normalizeHostedZoneId(zoneId)] = (
        zoneState._result?.VPCs ?? []
      )
        .filter((vpc) => vpc.VPCId != null)
        .map((vpc) => ({ vpcId: vpc.VPCId!, region: vpc.VPCRegion }));
    }
  }
  return associationsByZone;
}

/**
 * Resolve the hosted zones in an account, and the VPC associations of each private zone
 */
export async function getHostedZones(
  stateConnector: Connector,
  account: string,
  region: string,
): Promise<{
  zonePages: HostedZonesPage[];
  vpcAssociations: Record<string, VpcAssociation[]>;
}> {
  const [zonePages, getHostedZoneState] = await Promise.all([
    evaluateSelector<HostedZonesPage>(
      account,
      region,
      "Route53|ListHostedZonesByName|[]",
      stateConnector,
    ),
    evaluateSelector<GetHostedZoneState>(
      account,
      region,
      "Route53|GetHostedZone|[]",
      stateConnector,
    ),
  ]);
  return {
    zonePages: zonePages ?? [],
    vpcAssociations: getVpcAssociationsByZone(getHostedZoneState ?? []),
  };
}

export const Route53HostedZoneEntity: TranslatedEntity<
  HostedZoneState,
  HostedZonesPageWithVpcs,
  HostedZoneWithContext
> = {
  version: "0.1.0",
  debugLabel: "route53-hosted-zone",
  provider: "aws",
  command: "ListHostedZonesByName",
  category: "route53",
  subcategory: "hosted-zone",
  nodeType: "route53-hosted-zone",
  selector: "Route53|ListHostedZonesByName|[]",

  async getState(state, context) {
    const { zonePages, vpcAssociations } = await getHostedZones(
      state,
      context.account,
      context.region,
    );
    return zonePages.map((page) => ({
      ...page,
      _vpcAssociations: vpcAssociations,
    }));
  },

  translate(val) {
    return (val._result.HostedZones ?? [])
      .filter((zone) => zone.Id != null)
      .map((zone) => ({
        ...zone,
        $vpcAssociations:
          val._vpcAssociations[normalizeHostedZoneId(zone.Id!)] ?? [],
        $metadata: val._metadata,
        $parameters: val._parameters,
      }));
  },

  components: {
    $metadata(val) {
      return {
        version: Route53HostedZoneEntity.version,
        timestamp: val.$metadata.timestamp,
      };
    },

    $graph(val) {
      const arn = buildHostedZoneArn(val.Id!, val.$metadata);
      return {
        id: arn,
        label: val.Name ?? normalizeHostedZoneId(val.Id!),
        nodeClass: "informational",
        nodeType: Route53HostedZoneEntity.nodeType,
        parent: val.$metadata.account,
      };
    },

    $source(val) {
      return {
        command: Route53HostedZoneEntity.command,
        parameters: val.$parameters,
      };
    },

    tenant(val) {
      return {
        tenantId: val.$metadata.account,
        provider: Route53HostedZoneEntity.provider,
        partition: val.$metadata.partition,
      };
    },

    resource(val) {
      return {
        id: buildHostedZoneArn(val.Id!, val.$metadata),
        name: val.Name ?? normalizeHostedZoneId(val.Id!),
        category: Route53HostedZoneEntity.category,
        subcategory: Route53HostedZoneEntity.subcategory,
      };
    },

    dns(val) {
      return {
        domains: val.Name != null ? [val.Name] : [],
      };
    },

    hostedZone(val): HostedZoneDetails {
      return {
        id: normalizeHostedZoneId(val.Id!),
        name: val.Name,
        privateZone: val.Config?.PrivateZone ?? false,
        comment: val.Config?.Comment,
        recordCount: val.ResourceRecordSetCount,
        vpcAssociations: val.$vpcAssociations,
      };
    },
  },
};
