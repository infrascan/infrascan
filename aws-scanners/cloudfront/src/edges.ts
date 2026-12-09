import { formatEdge, formatS3NodeId } from "@infrascan/core";
import { minimatch } from "minimatch";
import type {
  ListDistributionsCommandOutput,
  ListOriginAccessControlsCommandOutput,
} from "@aws-sdk/client-cloudfront";
import type {
  Connector,
  Logger,
  SelectedEdge,
  State,
} from "@infrascan/shared-types";
import type { ListBucketsCommandOutput } from "@aws-sdk/client-s3";
import { formatOriginAccessControlNodeId } from "./origin-access-control";

async function generateEdgesForS3BackedDistributions(
  connector: Connector,
  logger: Logger,
): Promise<SelectedEdge[]> {
  const cloudfrontS3Edges = new Map<string, SelectedEdge>();
  const addEdge = (edge: SelectedEdge) => {
    const edgeId = `${edge.source}-${edge.target}`;
    const alreadyAdded = cloudfrontS3Edges.has(edgeId);
    if (!alreadyAdded) {
      cloudfrontS3Edges.set(edgeId, edge);
    }
  };

  const cloudfrontDistributionsState: State<ListDistributionsCommandOutput>[] =
    await connector.getGlobalStateForServiceFunction(
      "CloudFront",
      "ListDistributions",
    );

  const originAccessControlsState: State<ListOriginAccessControlsCommandOutput>[] =
    await connector.getGlobalStateForServiceFunction(
      "CloudFront",
      "ListOriginAccessControls",
    );
  // OAC IDs are scoped to an account, so the scanned OACs are tracked per account
  const scannedOriginAccessControls = new Set(
    originAccessControlsState.flatMap(
      ({ _metadata, _result }) =>
        _result?.OriginAccessControlList?.Items?.map(
          (oac) => `${_metadata.account}/${oac.Id}`,
        ) ?? [],
    ),
  );

  const S3State: State<ListBucketsCommandOutput>[] =
    await connector.getGlobalStateForServiceFunction("S3", "ListBuckets");
  const scannedBuckets = new Set(
    S3State.flatMap(
      ({ _result }) => _result.Buckets?.map((bucket) => bucket.Name) ?? [],
    ),
  );

  for (const distributionsState of cloudfrontDistributionsState) {
    const { account, partition } = distributionsState._metadata;
    for (const distribution of distributionsState._result?.DistributionList
      ?.Items ?? []) {
      if (!distribution?.ARN) {
        /* eslint-disable no-continue  */
        continue;
      }
      const distributionArn = distribution.ARN;

      distribution.Origins?.Items?.forEach((distributionOrigin) => {
        const hasS3Domain =
          distributionOrigin?.DomainName?.endsWith(".s3.amazonaws.com") ||
          minimatch(
            distributionOrigin?.DomainName ?? "",
            "*.s3.*.amazonaws.com",
          );
        if (!hasS3Domain) {
          logger.debug(
            "Skipping CloudFront origin without an S3 domain:",
            distributionOrigin?.DomainName,
          );
          return;
        }

        const bucketName = distributionOrigin?.DomainName?.split(
          ".",
        ).shift() as string;

        // Only draw edges to buckets that were scanned, so the target node exists
        const isBucketScanned = scannedBuckets.has(bucketName);
        if (!isBucketScanned) {
          return;
        }
        const bucketNodeId = formatS3NodeId(bucketName);

        const originAccessControlId = distributionOrigin.OriginAccessControlId;
        const isOriginAccessControlScanned =
          !!originAccessControlId &&
          scannedOriginAccessControls.has(
            `${account}/${originAccessControlId}`,
          );
        if (isOriginAccessControlScanned) {
          // Route the edge through the OAC: distribution → OAC → bucket
          const oacNodeId = formatOriginAccessControlNodeId(
            account,
            originAccessControlId,
            partition,
          );
          addEdge(
            formatEdge(distributionArn, {
              name: `${
                distributionOrigin.Id ?? bucketName
              } Origin Access Control`,
              target: oacNodeId,
            }),
          );
          addEdge(
            formatEdge(oacNodeId, {
              name: `${bucketName} Origin Access`,
              target: bucketNodeId,
            }),
          );
          return;
        }

        addEdge(
          formatEdge(distributionArn, {
            name: `${bucketName} Distribution`,
            target: bucketNodeId,
          }),
        );
      });
    }
  }

  return Array.from(cloudfrontS3Edges.values());
}

export async function getEdges(
  connector: Connector,
  logger: Logger = console,
): Promise<SelectedEdge[]> {
  return generateEdgesForS3BackedDistributions(connector, logger);
}
