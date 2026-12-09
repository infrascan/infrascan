import type {
  ListResourceRecordSetsCommandInput,
  ListResourceRecordSetsCommandOutput,
  ResourceRecordSet,
} from "@aws-sdk/client-route-53";
import { evaluateSelector } from "@infrascan/core";
import {
  type TranslatedEntity,
  type BaseState,
  type Serialized,
  type State,
  type WithCallContext,
} from "@infrascan/shared-types";
import {
  getHostedZones,
  normalizeHostedZoneId,
  type VpcAssociation,
} from "./hosted-zone";

export interface AliasTarget {
  hostedZoneId?: string;
  dnsName?: string;
  evaluateTargetHealth?: boolean;
}

/**
 * The CAA record set which governs which certificate authorities may issue certificates for a record's name
 */
export interface CaaRecord {
  /**
   * The name the CAA record set is defined on: the record's own name, or the closest parent name in the same hosted zone
   */
  name: string;
  /**
   * CAA values e.g. `0 issue "amazon.com"`
   */
  values: string[];
}

/**
 * The hosted zone a record is defined in
 */
export interface RecordHostedZone {
  id: string;
  name?: string;
  /**
   * Private hosted zones are only resolvable from within their associated VPCs
   */
  privateZone?: boolean;
  /**
   * The VPCs the record can be resolved from, when the record is in a private hosted zone
   */
  vpcAssociations?: VpcAssociation[];
}

export interface Route53State {
  alias?: AliasTarget;
  resourceRecords?: string[];
  ttl?: number;
  caa?: CaaRecord;
  hostedZone?: RecordHostedZone;
}

export type Route53Record = BaseState<ListResourceRecordSetsCommandInput> & {
  route53: Route53State;
};
export type GraphState = Route53Record;

type RecordSetsPage = Serialized<
  State<ListResourceRecordSetsCommandOutput, ListResourceRecordSetsCommandInput>
>;

type RecordSetsPageWithCaa = State<
  ListResourceRecordSetsCommandOutput,
  ListResourceRecordSetsCommandInput
> & {
  /**
   * CAA values in the page's hosted zone, keyed by record name
   */
  _caa: Record<string, string[]>;
  /**
   * The hosted zone the page's records are defined in
   */
  _hostedZone?: RecordHostedZone;
};

type RecordWithContext = WithCallContext<
  ResourceRecordSet,
  ListResourceRecordSetsCommandInput
> & {
  Caa?: CaaRecord;
  $hostedZone?: RecordHostedZone;
};

/**
 * CAA records apply to the name they're defined on and to all names beneath it, unless overridden.
 * Walk up the record's name to find the closest CAA record set within its zone.
 * Note: CNAME targets are not followed.
 */
function findCaaRecord(
  name: string,
  caaByName: Record<string, string[]>,
): CaaRecord | undefined {
  let candidate = name;
  for (;;) {
    const values = caaByName[candidate];
    if (values != null) {
      return { name: candidate, values };
    }
    const separator = candidate.indexOf(".");
    if (separator === -1 || separator === candidate.length - 1) {
      return undefined;
    }
    candidate = candidate.slice(separator + 1);
  }
}

export const Route53RecordEntity: TranslatedEntity<
  Route53Record,
  RecordSetsPageWithCaa,
  RecordWithContext
> = {
  version: "0.3.0",
  debugLabel: "route53-record",
  provider: "aws",
  command: "ListResourceRecordSets",
  category: "route53",
  subcategory: "record",
  nodeType: "route53-record",
  selector: "Route53|ListResourceRecordSets|[]",

  async getState(state, context) {
    const [recordPages, { zonePages, vpcAssociations }] = await Promise.all([
      evaluateSelector<RecordSetsPage>(
        context.account,
        context.region,
        Route53RecordEntity.selector,
        state,
      ),
      getHostedZones(state, context.account, context.region),
    ]);
    const zonesById: Record<string, RecordHostedZone> = {};
    for (const zonePage of zonePages) {
      for (const zone of zonePage._result.HostedZones ?? []) {
        if (zone.Id != null) {
          const zoneId = normalizeHostedZoneId(zone.Id);
          const privateZone = zone.Config?.PrivateZone ?? false;
          zonesById[zoneId] = {
            id: zoneId,
            name: zone.Name,
            privateZone,
            vpcAssociations: privateZone
              ? vpcAssociations[zoneId] ?? []
              : undefined,
          };
        }
      }
    }
    // Record sets are paginated per hosted zone, so a zone's CAA records can span several pages
    const caaByZone: Record<string, Record<string, string[]>> = {};
    const zoneKey = (page: RecordSetsPage) =>
      page._parameters?.HostedZoneId ?? "";
    for (const page of recordPages) {
      const zoneId = zoneKey(page);
      const zoneCaa = caaByZone[zoneId] ?? {};
      caaByZone[zoneId] = zoneCaa;
      for (const record of page._result.ResourceRecordSets ?? []) {
        if (record.Type === "CAA" && record.Name != null) {
          zoneCaa[record.Name] = (zoneCaa[record.Name] ?? []).concat(
            (record.ResourceRecords ?? [])
              .map((caa) => caa.Value)
              .filter((value) => value != null),
          );
        }
      }
    }
    return recordPages.map((page) => ({
      ...page,
      _caa: caaByZone[zoneKey(page)] ?? {},
      _hostedZone: zonesById[normalizeHostedZoneId(zoneKey(page))],
    }));
  },

  translate(val) {
    return (val._result.ResourceRecordSets ?? [])
      .filter(
        (record) =>
          record.Type === "A" ||
          record.Type === "AAAA" ||
          record.Type === "CNAME",
      )
      .map((record) =>
        Object.assign(record, {
          Caa:
            record.Name != null
              ? findCaaRecord(record.Name, val._caa)
              : undefined,
          $hostedZone: val._hostedZone,
          $metadata: val._metadata,
          $parameters: val._parameters,
        }),
      );
  },

  components: {
    $metadata(val) {
      return {
        version: Route53RecordEntity.version,
        timestamp: val.$metadata.timestamp,
      };
    },

    $graph(val) {
      return {
        id: val.Name!,
        label: val.Name!,
        nodeClass: "visual",
        nodeType: Route53RecordEntity.nodeType,
        parent: val.$metadata.account,
      };
    },

    $source(val) {
      return {
        command: Route53RecordEntity.command,
        parameters: val.$parameters,
      };
    },

    tenant(val) {
      return {
        tenantId: val.$metadata.account,
        provider: Route53RecordEntity.provider,
        partition: val.$metadata.partition,
      };
    },

    resource(val) {
      return {
        id: val.Name!,
        name: val.Name!,
        category: Route53RecordEntity.category,
        subcategory: Route53RecordEntity.subcategory,
      };
    },

    dns(val) {
      const domains = [];
      if (val.Name) {
        domains.push(val.Name);
      }
      return {
        domains,
      };
    },

    route53(val): Route53State {
      const route53Context: Route53State = { ttl: val.TTL };
      if (
        val.AliasTarget?.HostedZoneId != null ||
        val.AliasTarget?.DNSName != null ||
        val.AliasTarget?.EvaluateTargetHealth != null
      ) {
        route53Context.alias = {
          hostedZoneId: val.AliasTarget?.HostedZoneId,
          dnsName: val.AliasTarget?.DNSName,
          evaluateTargetHealth: val.AliasTarget?.EvaluateTargetHealth,
        };
      }

      if (
        val.ResourceRecords?.length != null &&
        val.ResourceRecords.length > 0
      ) {
        route53Context.resourceRecords = val.ResourceRecords.map(
          (record) => record.Value,
        ).filter((record) => record != null);
      }

      if (val.Caa != null) {
        route53Context.caa = val.Caa;
      }

      if (val.$hostedZone != null) {
        route53Context.hostedZone = val.$hostedZone;
      }

      return route53Context;
    },
  },
};
