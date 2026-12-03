import * as ACM from "@aws-sdk/client-acm";
import type { ScannerDefinition } from "@infrascan/shared-types";

export type ACMFunctions = "ListCertificates" | "DescribeCertificate";

const ACMScanner: ScannerDefinition<"ACM", typeof ACM, ACMFunctions> = {
  provider: "aws",
  service: "acm",
  clientKey: "ACM",
  key: "ACM",
  callPerRegion: true,
  getters: [
    {
      fn: "ListCertificates",
      parameters: [
        {
          // Without an explicit keyTypes filter ListCertificates only returns
          // RSA_1024 and RSA_2048 certificates, silently dropping ECDSA (and
          // larger RSA) certificates. Request every key algorithm ACM supports.
          Key: "Includes",
          Value: {
            keyTypes: [
              "RSA_1024",
              "RSA_2048",
              "RSA_3072",
              "RSA_4096",
              "EC_prime256v1",
              "EC_secp384r1",
              "EC_secp521r1",
            ],
          },
        },
      ],
      paginationToken: {
        request: "NextToken",
        response: "NextToken",
      },
    },
    {
      fn: "DescribeCertificate",
      parameters: [
        {
          Key: "CertificateArn",
          Selector:
            "ACM|ListCertificates|[]._result.CertificateSummaryList[].CertificateArn",
        },
      ],
    },
  ],
};

export default ACMScanner;
