import { Route53Client } from "@aws-sdk/client-route-53";
import type { ServiceModule } from "@infrascan/shared-types";
import { getClient } from "./generated/client";
import {
  ListHostedZonesByName,
  GetHostedZone,
  ListResourceRecordSets,
} from "./generated/getters";
import { getEdges } from "./edges";
import { Route53RecordEntity } from "./graph";
import { Route53HostedZoneEntity } from "./hosted-zone";

const Route53Scanner: ServiceModule<Route53Client, "aws"> = {
  provider: "aws",
  service: "route-53",
  key: "Route53",
  getClient,
  callPerRegion: false,
  getters: [ListHostedZonesByName, GetHostedZone, ListResourceRecordSets],
  getEdges,
  entities: [Route53RecordEntity, Route53HostedZoneEntity],
};

export type {
  CaaRecord,
  GraphState,
  RecordHostedZone,
  Route53State,
} from "./graph";
export type {
  HostedZoneDetails,
  HostedZoneState,
  VpcAssociation,
} from "./hosted-zone";
export default Route53Scanner;
