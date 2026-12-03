import { KMSClient } from "@aws-sdk/client-kms";
import type { ServiceModule } from "@infrascan/shared-types";
import { getClient } from "./generated/client";
import { ListKeys, DescribeKey, ListAliases } from "./generated/getters";
import { KeyEntity } from "./graph";

const KMSScanner: ServiceModule<KMSClient, "aws"> = {
  provider: "aws",
  service: "kms",
  key: "KMS",
  getClient,
  callPerRegion: true,
  getters: [ListKeys, DescribeKey, ListAliases],
  entities: [KeyEntity],
};

export type { GraphState, KMS, KeyDetails, KeySchema } from "./graph";

export default KMSScanner;
