import * as Route53 from "@aws-sdk/client-route-53";
import type { ScannerDefinition } from "@infrascan/shared-types";

export type Route53Functions =
  | "ListHostedZonesByName"
  | "GetHostedZone"
  | "ListResourceRecordSets";

const Route53Scanner: ScannerDefinition<
  "Route53",
  typeof Route53,
  Route53Functions
> = {
  provider: "aws",
  service: "route-53",
  clientKey: "Route53",
  key: "Route53",
  callPerRegion: false,
  getters: [
    {
      fn: "ListHostedZonesByName",
      paginationToken: {
        request: "DNSName",
        response: "NextDNSName",
        extra: [{ request: "HostedZoneId", response: "NextHostedZoneId" }],
      },
    },
    {
      // Only private hosted zones are associated with VPCs, so public zones are skipped
      fn: "GetHostedZone",
      parameters: [
        {
          Key: "Id",
          Selector:
            "Route53|ListHostedZonesByName|[]._result.HostedZones[] | [?Config.PrivateZone].Id",
        },
      ],
    },
    {
      fn: "ListResourceRecordSets",
      parameters: [
        {
          Key: "HostedZoneId",
          Selector: "Route53|ListHostedZonesByName|[]._result.HostedZones[].Id",
        },
      ],
      paginationToken: {
        request: "StartRecordName",
        response: "NextRecordName",
        extra: [
          { request: "StartRecordType", response: "NextRecordType" },
          { request: "StartRecordIdentifier", response: "NextRecordIdentifier" },
        ],
      },
    },
  ],
};

export default Route53Scanner;
