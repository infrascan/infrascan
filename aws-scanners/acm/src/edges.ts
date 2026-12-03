import type { DescribeCertificateCommandOutput } from "@aws-sdk/client-acm";
import { evaluateSelectorGlobally, formatEdge } from "@infrascan/core";
import type { Connector, SelectedEdge, State } from "@infrascan/shared-types";

/**
 * Links each certificate to the resources ACM reports as using it (load
 * balancers, CloudFront distributions, API Gateway domains, ...).
 */
export async function getEdges(
  stateConnector: Connector,
): Promise<SelectedEdge[]> {
  const DescribeCertificateState: State<DescribeCertificateCommandOutput>[] =
    await evaluateSelectorGlobally(
      "ACM|DescribeCertificate|[]",
      stateConnector,
    );
  const edges: SelectedEdge[] = [];
  for (const state of DescribeCertificateState) {
    const certificateArn = state._result.Certificate?.CertificateArn;
    if (certificateArn != null) {
      for (const resourceArn of state._result.Certificate?.InUseBy ?? []) {
        edges.push(
          formatEdge(certificateArn, {
            name: "TLS Certificate",
            target: resourceArn,
          }),
        );
      }
    }
  }
  return edges;
}
