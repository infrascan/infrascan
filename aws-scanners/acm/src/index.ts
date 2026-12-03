import { ACMClient } from "@aws-sdk/client-acm";
import type { ServiceModule } from "@infrascan/shared-types";
import { getClient } from "./generated/client";
import { ListCertificates, DescribeCertificate } from "./generated/getters";
import { getEdges } from "./edges";
import { CertificateEntity } from "./graph";

const ACMScanner: ServiceModule<ACMClient, "aws"> = {
  provider: "aws",
  service: "acm",
  key: "ACM",
  getClient,
  callPerRegion: true,
  getters: [ListCertificates, DescribeCertificate],
  getEdges,
  entities: [CertificateEntity],
};

export type {
  GraphState,
  ACMCertificateState,
  CertificateDetails,
} from "./graph";

export default ACMScanner;
