import { mkdtempSync } from "fs";
import t from "tap";
import { env } from "process";
import { join } from "path";
import { tmpdir } from "os";
import { mockClient } from "aws-sdk-client-mock";
import { fromProcess } from "@aws-sdk/credential-providers";
import {
  GetDistributionConfigCommand,
  ListDistributionsCommand,
  ListOriginAccessControlsCommand,
  ListTagsForResourceCommand,
} from "@aws-sdk/client-cloudfront";
import buildFsConnector from "@infrascan/fs-connector";
import {
  formatS3NodeId,
  generateNodesFromEntity,
  Graph,
} from "@infrascan/core";
import type { BaseState } from "@infrascan/shared-types";
import CloudfrontScanner, { formatOriginAccessControlNodeId } from ".";

const stateDirectoryPrefix = "infrascan-test-state-";
const baseDirectory =
  env.DEBUG_STATE != null
    ? stateDirectoryPrefix
    : join(tmpdir(), stateDirectoryPrefix);
const tmpDir = mkdtempSync(baseDirectory);
const connector = buildFsConnector(tmpDir);

t.test(
  "State is pulled correctly from Cloudfront, and formatted as expected",
  async ({ ok, equal }) => {
    const testContext = {
      region: "us-east-1",
      account: "0".repeat(8),
    };
    const cloudfrontClient = CloudfrontScanner.getClient(
      fromProcess(),
      testContext,
    );

    const mockedCloudfrontClient = mockClient(cloudfrontClient);

    // Mock each of the functions used to pull state
    const distributionArn = "arn:aws:0000000:us-east-1:cloudfront:distribution";
    const mockDistribution = {
      Id: "",
      ARN: distributionArn,
      Status: "",
      LastModifiedTime: new Date(),
      DomainName: "foo.com",
      Aliases: {
        Quantity: 0,
      },
      Origins: {
        Quantity: 0,
        Items: [],
      },
      DefaultCacheBehavior: {
        TargetOriginId: "",
        ViewerProtocolPolicy: "",
      },
      CacheBehaviors: {
        Quantity: 0,
      },
      CustomErrorResponses: {
        Quantity: 0,
      },
      Comment: "",
      PriceClass: "",
      Enabled: true,
      ViewerCertificate: {},
      Staging: false,
      Restrictions: {
        GeoRestriction: { RestrictionType: "", Quantity: 0 },
      },
      WebACLId: "",
      HttpVersion: "",
      IsIPV6Enabled: true,
    };
    mockedCloudfrontClient.on(ListDistributionsCommand).resolves({
      DistributionList: {
        Marker: "",
        MaxItems: 10,
        Quantity: 1,
        IsTruncated: false,
        Items: [mockDistribution],
      },
    });

    await Promise.all(
      CloudfrontScanner.getters.map((getter) =>
        getter(cloudfrontClient, connector, testContext),
      ),
    );

    const callCount = mockedCloudfrontClient.commandCalls(
      ListDistributionsCommand,
    ).length;
    equal(callCount, 1);

    for (const entity of CloudfrontScanner.entities ?? []) {
      const nodeProducer = generateNodesFromEntity(
        connector,
        testContext,
        entity,
      );
      for await (const node of nodeProducer) {
        ok(node.$graph.id);
        ok(node.$graph.label);
        ok(node.$metadata.version);
        equal(node.tenant.tenantId, testContext.account);
        equal(node.tenant.provider, "aws");
        // CloudFront is a global service, so distributions sit directly under the account node
        equal(node.$graph.parent, testContext.account);
        equal(node.$source?.command, entity.command);
        equal(node.resource.category, entity.category);
        equal(node.resource.subcategory, entity.subcategory);
        equal(node.dns?.domains.length, 1);
        equal(node.dns?.domains[0], mockDistribution.DomainName);
      }
    }
  },
);

t.test(
  "CloudFront is scanned once as a global service, and its nodes and edges resolve without a region node",
  async ({ equal, same }) => {
    // Global scanners are called once, with the scan's default region as context
    equal(CloudfrontScanner.callPerRegion, false);

    const globalConnector = buildFsConnector(mkdtempSync(baseDirectory));
    const defaultContext = {
      region: "us-east-1",
      account: "1".repeat(12),
    };
    const bucketName = "static-assets";
    const distributionArn = `arn:aws:cloudfront::${defaultContext.account}:distribution/EDFDVBD6EXAMPLE`;

    const cloudfrontClient = CloudfrontScanner.getClient(
      fromProcess(),
      defaultContext,
    );
    const mockedCloudfrontClient = mockClient(cloudfrontClient);
    mockedCloudfrontClient.on(ListDistributionsCommand).resolves({
      DistributionList: {
        Marker: "",
        MaxItems: 10,
        Quantity: 1,
        IsTruncated: false,
        Items: [
          {
            Id: "EDFDVBD6EXAMPLE",
            ARN: distributionArn,
            Status: "Deployed",
            LastModifiedTime: new Date(),
            DomainName: "d111111abcdef8.cloudfront.net",
            Aliases: { Quantity: 0 },
            Origins: {
              Quantity: 1,
              Items: [
                {
                  Id: "s3-origin",
                  DomainName: `${bucketName}.s3.amazonaws.com`,
                },
              ],
            },
            DefaultCacheBehavior: {
              TargetOriginId: "s3-origin",
              ViewerProtocolPolicy: "redirect-to-https",
            },
            CacheBehaviors: { Quantity: 0 },
            CustomErrorResponses: { Quantity: 0 },
            Comment: "",
            PriceClass: "PriceClass_All",
            Enabled: true,
            ViewerCertificate: {},
            Staging: false,
            Restrictions: {
              GeoRestriction: { RestrictionType: "none", Quantity: 0 },
            },
            WebACLId: "",
            HttpVersion: "http2",
            IsIPV6Enabled: true,
          },
        ],
      },
    });

    for (const getter of CloudfrontScanner.getters) {
      await getter(cloudfrontClient, globalConnector, defaultContext);
    }
    equal(
      mockedCloudfrontClient.commandCalls(ListDistributionsCommand).length,
      1,
    );

    // S3 is also global, so its state is recorded against the default region
    await globalConnector.onServiceScanCompleteCallback(
      defaultContext.account,
      defaultContext.region,
      "S3",
      "ListBuckets",
      [
        {
          _metadata: { ...defaultContext, timestamp: Date.now() },
          _parameters: {},
          _result: { Buckets: [{ Name: bucketName }] },
        },
      ],
    );

    // Global services are added to the graph before any region nodes exist
    const graph = Graph();
    graph.addNode({
      $graph: { id: defaultContext.account },
    } as unknown as BaseState);
    graph.addNode({
      $graph: {
        id: formatS3NodeId(bucketName),
        parent: defaultContext.account,
      },
    } as unknown as BaseState);

    const nodes: BaseState[] = [];
    for (const entity of CloudfrontScanner.entities ?? []) {
      for await (const node of generateNodesFromEntity(
        globalConnector,
        defaultContext,
        entity,
      )) {
        nodes.push(node);
        graph.addNode(node);
      }
    }
    equal(nodes.length, 1);
    equal(nodes[0].$graph.parent, defaultContext.account);
    equal(
      graph.getNode(distributionArn)?.parent?.$graph.id,
      defaultContext.account,
    );

    const edges = await CloudfrontScanner.getEdges!(globalConnector);
    same(
      edges.map(({ source, target }) => ({ source, target })),
      [{ source: distributionArn, target: formatS3NodeId(bucketName) }],
    );
    for (const edge of edges) {
      graph.addEdge({ ...edge, metadata: edge.metadata ?? {} });
    }
    equal(graph.edges.length, 1);
  },
);

t.test(
  "Viewer and origin TLS settings are exposed on distribution nodes",
  async ({ equal, same, ok }) => {
    const tlsConnector = buildFsConnector(mkdtempSync(baseDirectory));
    const tlsContext = {
      region: "us-east-1",
      account: "2".repeat(12),
    };
    const certificateArn = `arn:aws:acm:us-east-1:${tlsContext.account}:certificate/abcd-1234`;
    const baseDistribution = {
      Status: "Deployed",
      LastModifiedTime: new Date(),
      Aliases: { Quantity: 0 },
      CustomErrorResponses: { Quantity: 0 },
      Comment: "",
      PriceClass: "PriceClass_All",
      Enabled: true,
      Staging: false,
      Restrictions: {
        GeoRestriction: { RestrictionType: "none" as const, Quantity: 0 },
      },
      IsIPV6Enabled: true,
    };
    const customOriginArn = `arn:aws:cloudfront::${tlsContext.account}:distribution/CUSTOMCERT`;
    const allowAllArn = `arn:aws:cloudfront::${tlsContext.account}:distribution/ALLOWALL`;
    const defaultCertArn = `arn:aws:cloudfront::${tlsContext.account}:distribution/DEFAULTCERT`;

    const cloudfrontClient = CloudfrontScanner.getClient(
      fromProcess(),
      tlsContext,
    );
    const mockedCloudfrontClient = mockClient(cloudfrontClient);
    mockedCloudfrontClient.on(ListDistributionsCommand).resolves({
      DistributionList: {
        Marker: "",
        MaxItems: 10,
        Quantity: 3,
        IsTruncated: false,
        Items: [
          {
            ...baseDistribution,
            Id: "CUSTOMCERT",
            ARN: customOriginArn,
            DomainName: "d1.cloudfront.net",
            Origins: {
              Quantity: 1,
              Items: [
                {
                  Id: "api-origin",
                  DomainName: "api.example.com",
                  CustomOriginConfig: {
                    HTTPPort: 80,
                    HTTPSPort: 8443,
                    OriginProtocolPolicy: "https-only",
                    OriginSslProtocols: {
                      Quantity: 1,
                      Items: ["TLSv1.2"],
                    },
                  },
                },
              ],
            },
            DefaultCacheBehavior: {
              TargetOriginId: "api-origin",
              ViewerProtocolPolicy: "redirect-to-https",
            },
            CacheBehaviors: {
              Quantity: 1,
              Items: [
                {
                  PathPattern: "/secure/*",
                  TargetOriginId: "api-origin",
                  ViewerProtocolPolicy: "https-only",
                },
              ],
            },
            ViewerCertificate: {
              CloudFrontDefaultCertificate: false,
              ACMCertificateArn: certificateArn,
              SSLSupportMethod: "sni-only",
              MinimumProtocolVersion: "TLSv1.2_2021",
              CertificateSource: "acm",
            },
            WebACLId: `arn:aws:wafv2:us-east-1:${tlsContext.account}:global/webacl/example/1234`,
            HttpVersion: "http2and3",
          },
          {
            ...baseDistribution,
            Id: "ALLOWALL",
            ARN: allowAllArn,
            DomainName: "d2.cloudfront.net",
            Origins: { Quantity: 0, Items: [] },
            DefaultCacheBehavior: {
              TargetOriginId: "",
              ViewerProtocolPolicy: "redirect-to-https",
            },
            CacheBehaviors: {
              Quantity: 1,
              Items: [
                {
                  PathPattern: "/legacy/*",
                  TargetOriginId: "",
                  ViewerProtocolPolicy: "allow-all",
                },
              ],
            },
            ViewerCertificate: {
              CloudFrontDefaultCertificate: false,
              IAMCertificateId: "ASCAEXAMPLE",
              SSLSupportMethod: "sni-only",
              MinimumProtocolVersion: "TLSv1",
              CertificateSource: "iam",
            },
            WebACLId: "",
            HttpVersion: "http2",
          },
          {
            ...baseDistribution,
            Id: "DEFAULTCERT",
            ARN: defaultCertArn,
            DomainName: "d3.cloudfront.net",
            Origins: {
              Quantity: 1,
              Items: [
                {
                  Id: "s3-origin",
                  DomainName: "bucket.s3.amazonaws.com",
                  S3OriginConfig: { OriginAccessIdentity: "" },
                },
              ],
            },
            DefaultCacheBehavior: {
              TargetOriginId: "s3-origin",
              ViewerProtocolPolicy: "https-only",
            },
            CacheBehaviors: { Quantity: 0 },
            ViewerCertificate: {
              CloudFrontDefaultCertificate: true,
              MinimumProtocolVersion: "TLSv1",
              CertificateSource: "cloudfront",
            },
            WebACLId: "",
            HttpVersion: "http2",
          },
        ],
      },
    });

    for (const getter of CloudfrontScanner.getters) {
      await getter(cloudfrontClient, tlsConnector, tlsContext);
    }

    const nodes = new Map<string, BaseState & Record<string, unknown>>();
    for (const entity of CloudfrontScanner.entities ?? []) {
      for await (const node of generateNodesFromEntity(
        tlsConnector,
        tlsContext,
        entity,
      )) {
        nodes.set(node.$graph.id, node as BaseState & Record<string, unknown>);
      }
    }
    equal(nodes.size, 3);

    // ACM certificate, modern policy, every behaviour forces HTTPS, custom origin
    const customNode = nodes.get(customOriginArn);
    ok(customNode);
    equal(customNode?.$metadata.version, "0.3.0");
    same(customNode?.tls, {
      endpoints: [
        {
          port: 443,
          protocol: "HTTPS",
          policy: "TLSv1.2_2021",
          minimumProtocolVersion: "TLSv1.2_2021",
          certificates: [certificateArn],
        },
      ],
      required: true,
    });
    equal(customNode?.tls?.endpoints[0].protocols, undefined);
    const customDistribution = customNode?.distribution as
      | Record<string, unknown>
      | undefined;
    same(customDistribution?.viewerCertificate, {
      minimumProtocolVersion: "TLSv1.2_2021",
      sslSupportMethod: "sni-only",
      acmCertificateArn: certificateArn,
      cloudFrontDefaultCertificate: false,
      certificateSource: "acm",
    });
    equal(customDistribution?.httpVersion, "http2and3");
    equal(customDistribution?.viewerProtocolPolicy, "redirect-to-https");
    equal(
      customDistribution?.webAclId,
      `arn:aws:wafv2:us-east-1:${tlsContext.account}:global/webacl/example/1234`,
    );
    same(customDistribution?.origins, [
      {
        id: "api-origin",
        domainName: "api.example.com",
        originProtocolPolicy: "https-only",
        originSslProtocols: ["TLSv1.2"],
        httpsPort: 8443,
        httpPort: 80,
      },
    ]);
    // Existing fields are preserved
    equal(
      (customDistribution?.cacheBehaviours as unknown[] | undefined)?.length,
      1,
    );

    // A single allow-all behaviour means TLS is not required
    const allowAllNode = nodes.get(allowAllArn);
    ok(allowAllNode);
    equal(allowAllNode?.tls?.required, false);
    same(allowAllNode?.tls?.endpoints[0].certificates, ["ASCAEXAMPLE"]);
    equal(allowAllNode?.tls?.endpoints[0].minimumProtocolVersion, "TLSv1");
    const allowAllDistribution = allowAllNode?.distribution as
      | Record<string, unknown>
      | undefined;
    equal(allowAllDistribution?.webAclId, undefined);
    same(allowAllDistribution?.origins, []);

    // Default *.cloudfront.net certificate presents no custom certificate
    const defaultCertNode = nodes.get(defaultCertArn);
    ok(defaultCertNode);
    equal(defaultCertNode?.tls?.required, true);
    equal(defaultCertNode?.tls?.endpoints.length, 1);
    equal(defaultCertNode?.tls?.endpoints[0].certificates, undefined);
    equal(defaultCertNode?.tls?.endpoints[0].policy, "TLSv1");
    const defaultCertDistribution = defaultCertNode?.distribution as
      | Record<string, unknown>
      | undefined;
    same(defaultCertDistribution?.viewerCertificate, {
      minimumProtocolVersion: "TLSv1",
      cloudFrontDefaultCertificate: true,
      certificateSource: "cloudfront",
    });
    same(defaultCertDistribution?.origins, [
      { id: "s3-origin", domainName: "bucket.s3.amazonaws.com" },
    ]);
  },
);

t.test(
  "Distribution settings, config, tags and origin access controls are exposed",
  async ({ equal, same, ok }) => {
    const oacConnector = buildFsConnector(mkdtempSync(baseDirectory));
    const oacContext = {
      region: "us-east-1",
      account: "3".repeat(12),
    };
    const distributionId = "EOACEXAMPLE";
    const distributionArn = `arn:aws:cloudfront::${oacContext.account}:distribution/${distributionId}`;
    const oaiDistributionId = "EOAIEXAMPLE";
    const oaiDistributionArn = `arn:aws:cloudfront::${oacContext.account}:distribution/${oaiDistributionId}`;
    const oacId = "E2QWRUHAPOMQZL";
    const oacNodeId = formatOriginAccessControlNodeId(
      oacContext.account,
      oacId,
    );
    const privateBucket = "private-assets";
    const legacyBucket = "legacy-assets";
    const lastModifiedTime = new Date("2026-11-01T10:00:00.000Z");

    const baseDistribution = {
      Status: "Deployed",
      LastModifiedTime: lastModifiedTime,
      CacheBehaviors: { Quantity: 0 },
      Comment: "",
      ViewerCertificate: { CloudFrontDefaultCertificate: true },
      WebACLId: "",
      HttpVersion: "http2" as const,
    };

    const cloudfrontClient = CloudfrontScanner.getClient(
      fromProcess(),
      oacContext,
    );
    const mockedCloudfrontClient = mockClient(cloudfrontClient);
    mockedCloudfrontClient.on(ListDistributionsCommand).resolves({
      DistributionList: {
        Marker: "",
        MaxItems: 10,
        Quantity: 2,
        IsTruncated: false,
        Items: [
          {
            ...baseDistribution,
            Id: distributionId,
            ARN: distributionArn,
            DomainName: "d4.cloudfront.net",
            Aliases: { Quantity: 2, Items: ["example.com", "www.example.com"] },
            Origins: {
              Quantity: 2,
              Items: [
                {
                  Id: "s3-oac-origin",
                  DomainName: `${privateBucket}.s3.us-east-1.amazonaws.com`,
                  OriginPath: "/site",
                  S3OriginConfig: { OriginAccessIdentity: "" },
                  OriginAccessControlId: oacId,
                  ConnectionAttempts: 3,
                  ConnectionTimeout: 10,
                  OriginShield: {
                    Enabled: true,
                    OriginShieldRegion: "us-east-1",
                  },
                },
                {
                  Id: "vpc-origin",
                  DomainName: "internal.example.com",
                  CustomHeaders: {
                    Quantity: 1,
                    Items: [{ HeaderName: "X-Origin-Auth", HeaderValue: "s" }],
                  },
                  VpcOriginConfig: {
                    VpcOriginId: "vo_EXAMPLE",
                    OriginReadTimeout: 30,
                    OriginKeepaliveTimeout: 5,
                  },
                },
              ],
            },
            DefaultCacheBehavior: {
              TargetOriginId: "s3-oac-origin",
              ViewerProtocolPolicy: "redirect-to-https",
            },
            CustomErrorResponses: {
              Quantity: 1,
              Items: [
                {
                  ErrorCode: 404,
                  ResponsePagePath: "/404.html",
                  ResponseCode: "404",
                  ErrorCachingMinTTL: 10,
                },
              ],
            },
            PriceClass: "PriceClass_100",
            Enabled: true,
            Staging: false,
            Restrictions: {
              GeoRestriction: {
                RestrictionType: "blacklist",
                Quantity: 2,
                Items: ["KP", "IR"],
              },
            },
            IsIPV6Enabled: false,
          },
          {
            ...baseDistribution,
            Status: "InProgress",
            Id: oaiDistributionId,
            ARN: oaiDistributionArn,
            DomainName: "d5.cloudfront.net",
            Aliases: { Quantity: 0 },
            Origins: {
              Quantity: 1,
              Items: [
                {
                  Id: "s3-oai-origin",
                  DomainName: `${legacyBucket}.s3.amazonaws.com`,
                  S3OriginConfig: {
                    OriginAccessIdentity:
                      "origin-access-identity/cloudfront/E1EXAMPLE",
                  },
                },
              ],
            },
            DefaultCacheBehavior: {
              TargetOriginId: "s3-oai-origin",
              ViewerProtocolPolicy: "https-only",
            },
            CustomErrorResponses: { Quantity: 0 },
            PriceClass: "PriceClass_All",
            Enabled: false,
            Staging: true,
            Restrictions: {
              GeoRestriction: { RestrictionType: "none", Quantity: 0 },
            },
            IsIPV6Enabled: true,
          },
        ],
      },
    });
    mockedCloudfrontClient
      .on(GetDistributionConfigCommand, { Id: distributionId })
      .resolves({
        ETag: "E1",
        DistributionConfig: {
          CallerReference: "ref",
          Comment: "",
          Enabled: true,
          Origins: { Quantity: 0 },
          DefaultCacheBehavior: {
            TargetOriginId: "s3-oac-origin",
            ViewerProtocolPolicy: "redirect-to-https",
          },
          DefaultRootObject: "index.html",
          Logging: {
            Enabled: true,
            IncludeCookies: false,
            Bucket: "logs.s3.amazonaws.com",
            Prefix: "cf/",
          },
          ContinuousDeploymentPolicyId: "cdp-1234",
        },
      });
    mockedCloudfrontClient
      .on(GetDistributionConfigCommand, { Id: oaiDistributionId })
      .rejects(new Error("AccessDenied"));
    mockedCloudfrontClient
      .on(ListTagsForResourceCommand, { Resource: distributionArn })
      .resolves({
        Tags: { Items: [{ Key: "team", Value: "web" }] },
      });
    mockedCloudfrontClient
      .on(ListTagsForResourceCommand, { Resource: oaiDistributionArn })
      .resolves({ Tags: { Items: [] } });
    mockedCloudfrontClient.on(ListOriginAccessControlsCommand).resolves({
      OriginAccessControlList: {
        Marker: "",
        MaxItems: 100,
        IsTruncated: false,
        Quantity: 1,
        Items: [
          {
            Id: oacId,
            Name: "private-assets-oac",
            Description: "Signs requests to the private bucket",
            SigningProtocol: "sigv4",
            SigningBehavior: "always",
            OriginAccessControlOriginType: "s3",
          },
        ],
      },
    });

    // GetDistributionConfig and ListTagsForResource depend on ListDistributions state
    for (const getter of CloudfrontScanner.getters) {
      await getter(cloudfrontClient, oacConnector, oacContext, {
        ...console,
        warn: () => {},
        error: () => {},
      });
    }
    equal(
      mockedCloudfrontClient.commandCalls(GetDistributionConfigCommand).length,
      2,
    );
    equal(
      mockedCloudfrontClient.commandCalls(ListTagsForResourceCommand).length,
      2,
    );
    equal(
      mockedCloudfrontClient.commandCalls(ListOriginAccessControlsCommand)
        .length,
      1,
    );

    const nodes = new Map<string, BaseState & Record<string, unknown>>();
    for (const entity of CloudfrontScanner.entities ?? []) {
      for await (const node of generateNodesFromEntity(
        oacConnector,
        oacContext,
        entity,
      )) {
        nodes.set(node.$graph.id, node as BaseState & Record<string, unknown>);
      }
    }
    equal(nodes.size, 3);

    const oacDistributionNode = nodes.get(distributionArn);
    ok(oacDistributionNode);
    same(oacDistributionNode?.tags, [{ key: "team", value: "web" }]);
    // Aliases stay merged into dns, and are also exposed on their own
    same(oacDistributionNode?.dns?.domains, [
      "d4.cloudfront.net",
      "example.com",
      "www.example.com",
    ]);
    const distribution = oacDistributionNode?.distribution as Record<
      string,
      unknown
    >;
    equal(distribution.id, distributionId);
    equal(distribution.enabled, true);
    equal(distribution.status, "Deployed");
    equal(distribution.lastModifiedTime, lastModifiedTime.getTime());
    equal(distribution.staging, false);
    equal(distribution.priceClass, "PriceClass_100");
    equal(distribution.ipv6Enabled, false);
    same(distribution.aliases, ["example.com", "www.example.com"]);
    same(distribution.geoRestriction, {
      restrictionType: "blacklist",
      locations: ["KP", "IR"],
    });
    same(distribution.customErrorResponses, [
      {
        errorCode: 404,
        responsePagePath: "/404.html",
        responseCode: "404",
        errorCachingMinTtl: 10,
      },
    ]);
    equal(distribution.defaultRootObject, "index.html");
    same(distribution.logging, {
      enabled: true,
      includeCookies: false,
      bucket: "logs.s3.amazonaws.com",
      prefix: "cf/",
    });
    equal(distribution.continuousDeploymentPolicyId, "cdp-1234");
    same(distribution.origins, [
      {
        id: "s3-oac-origin",
        domainName: `${privateBucket}.s3.us-east-1.amazonaws.com`,
        originAccessControlId: oacId,
        originPath: "/site",
        connectionAttempts: 3,
        connectionTimeout: 10,
        originShield: { enabled: true, region: "us-east-1" },
      },
      {
        id: "vpc-origin",
        domainName: "internal.example.com",
        customHeaders: [{ name: "X-Origin-Auth", value: "s" }],
        vpcOrigin: {
          vpcOriginId: "vo_EXAMPLE",
          originReadTimeout: 30,
          originKeepaliveTimeout: 5,
        },
      },
    ]);

    // GetDistributionConfig failed for this distribution, so its config-only fields are unset
    const oaiDistributionNode = nodes.get(oaiDistributionArn);
    ok(oaiDistributionNode);
    same(oaiDistributionNode?.tags, []);
    const oaiDistribution = oaiDistributionNode?.distribution as Record<
      string,
      unknown
    >;
    equal(oaiDistribution.enabled, false);
    equal(oaiDistribution.staging, true);
    equal(oaiDistribution.status, "InProgress");
    same(oaiDistribution.aliases, []);
    same(oaiDistribution.geoRestriction, {
      restrictionType: "none",
      locations: [],
    });
    equal(oaiDistribution.defaultRootObject, undefined);
    equal(oaiDistribution.logging, undefined);
    equal(
      (oaiDistribution.origins as Record<string, unknown>[])[0]
        .originAccessIdentity,
      "origin-access-identity/cloudfront/E1EXAMPLE",
    );

    const oacNode = nodes.get(oacNodeId);
    ok(oacNode);
    equal(oacNode?.$graph.label, "private-assets-oac");
    equal(oacNode?.$graph.nodeType, "cloudfront-origin-access-control");
    equal(oacNode?.$graph.parent, oacContext.account);
    equal(
      oacNode?.resource.description,
      "Signs requests to the private bucket",
    );
    same(oacNode?.originAccessControl, {
      id: oacId,
      name: "private-assets-oac",
      originType: "s3",
      signingBehavior: "always",
      signingProtocol: "sigv4",
    });

    await oacConnector.onServiceScanCompleteCallback(
      oacContext.account,
      oacContext.region,
      "S3",
      "ListBuckets",
      [
        {
          _metadata: { ...oacContext, timestamp: Date.now() },
          _parameters: {},
          _result: {
            Buckets: [{ Name: privateBucket }, { Name: legacyBucket }],
          },
        },
      ],
    );

    // The OAC origin is drawn distribution → OAC → bucket; the OAI origin goes straight to its bucket
    const edges = await CloudfrontScanner.getEdges!(oacConnector);
    same(
      edges.map(({ source, target }) => ({ source, target })),
      [
        { source: distributionArn, target: oacNodeId },
        { source: oacNodeId, target: formatS3NodeId(privateBucket) },
        {
          source: oaiDistributionArn,
          target: formatS3NodeId(legacyBucket),
        },
      ],
    );
  },
);

t.test(
  "Edges are only drawn to scanned buckets, and skip OACs that weren't scanned",
  async ({ same }) => {
    const edgeConnector = buildFsConnector(mkdtempSync(baseDirectory));
    const edgeContext = { region: "us-east-1", account: "4".repeat(12) };
    const distributionArn = `arn:aws:cloudfront::${edgeContext.account}:distribution/EEDGES`;
    const metadata = { ...edgeContext, timestamp: Date.now() };

    await edgeConnector.onServiceScanCompleteCallback(
      edgeContext.account,
      edgeContext.region,
      "CloudFront",
      "ListDistributions",
      [
        {
          _metadata: metadata,
          _parameters: {},
          _result: {
            DistributionList: {
              Items: [
                {
                  ARN: distributionArn,
                  Origins: {
                    Items: [
                      {
                        Id: "unscanned-oac",
                        DomainName: "scanned.s3.amazonaws.com",
                        OriginAccessControlId: "EUNSCANNED",
                      },
                      { Id: "other", DomainName: "unscanned.s3.amazonaws.com" },
                    ],
                  },
                },
              ],
            },
          },
        },
      ],
    );
    await edgeConnector.onServiceScanCompleteCallback(
      edgeContext.account,
      edgeContext.region,
      "S3",
      "ListBuckets",
      [
        {
          _metadata: metadata,
          _parameters: {},
          _result: { Buckets: [{ Name: "scanned" }] },
        },
      ],
    );

    const edges = await CloudfrontScanner.getEdges!(edgeConnector);
    same(
      edges.map(({ source, target }) => ({ source, target })),
      [{ source: distributionArn, target: formatS3NodeId("scanned") }],
    );
  },
);

t.test(
  "Distributions and origin access controls are read across every page",
  async ({ equal, same }) => {
    const pagedConnector = buildFsConnector(mkdtempSync(baseDirectory));
    const pagedContext = { region: "us-east-1", account: "5".repeat(12) };
    const distributionArn = (id: string) =>
      `arn:aws:cloudfront::${pagedContext.account}:distribution/${id}`;
    const buildDistribution = (id: string) => ({
      Id: id,
      ARN: distributionArn(id),
      Status: "Deployed",
      LastModifiedTime: new Date(),
      DomainName: `${id.toLowerCase()}.cloudfront.net`,
      Aliases: { Quantity: 0 },
      Origins: { Quantity: 0, Items: [] },
      DefaultCacheBehavior: {
        TargetOriginId: "",
        ViewerProtocolPolicy: "https-only" as const,
      },
      CacheBehaviors: { Quantity: 0 },
      CustomErrorResponses: { Quantity: 0 },
      Comment: "",
      PriceClass: "PriceClass_All" as const,
      Enabled: true,
      ViewerCertificate: {},
      Staging: false,
      Restrictions: {
        GeoRestriction: { RestrictionType: "none" as const, Quantity: 0 },
      },
      WebACLId: "",
      HttpVersion: "http2" as const,
      IsIPV6Enabled: true,
    });
    const buildOac = (id: string) => ({
      Id: id,
      Name: id,
      Description: "",
      SigningProtocol: "sigv4" as const,
      SigningBehavior: "always" as const,
      OriginAccessControlOriginType: "s3" as const,
    });

    const cloudfrontClient = CloudfrontScanner.getClient(
      fromProcess(),
      pagedContext,
    );
    const mockedCloudfrontClient = mockClient(cloudfrontClient);
    mockedCloudfrontClient
      .on(ListDistributionsCommand, { Marker: undefined })
      .resolves({
        DistributionList: {
          Marker: "",
          NextMarker: "page-2",
          MaxItems: 1,
          Quantity: 1,
          IsTruncated: true,
          Items: [buildDistribution("EPAGEONE")],
        },
      })
      .on(ListDistributionsCommand, { Marker: "page-2" })
      .resolves({
        DistributionList: {
          Marker: "page-2",
          MaxItems: 1,
          Quantity: 1,
          IsTruncated: false,
          Items: [buildDistribution("EPAGETWO")],
        },
      });
    mockedCloudfrontClient
      .on(ListOriginAccessControlsCommand, { Marker: undefined })
      .resolves({
        OriginAccessControlList: {
          Marker: "",
          NextMarker: "oac-page-2",
          MaxItems: 1,
          Quantity: 1,
          IsTruncated: true,
          Items: [buildOac("EOACONE")],
        },
      })
      .on(ListOriginAccessControlsCommand, { Marker: "oac-page-2" })
      .resolves({
        OriginAccessControlList: {
          Marker: "oac-page-2",
          MaxItems: 1,
          Quantity: 1,
          IsTruncated: false,
          Items: [buildOac("EOACTWO")],
        },
      });
    mockedCloudfrontClient.on(GetDistributionConfigCommand).resolves({});
    mockedCloudfrontClient
      .on(ListTagsForResourceCommand)
      .resolves({ Tags: { Items: [] } });

    for (const getter of CloudfrontScanner.getters) {
      await getter(cloudfrontClient, pagedConnector, pagedContext);
    }

    same(
      mockedCloudfrontClient
        .commandCalls(ListDistributionsCommand)
        .map((call) => call.args[0].input.Marker),
      [undefined, "page-2"],
    );
    same(
      mockedCloudfrontClient
        .commandCalls(ListOriginAccessControlsCommand)
        .map((call) => call.args[0].input.Marker),
      [undefined, "oac-page-2"],
    );
    // Calls that depend on ListDistributions cover the distributions from both pages
    same(
      mockedCloudfrontClient
        .commandCalls(GetDistributionConfigCommand)
        .map((call) => call.args[0].input.Id),
      ["EPAGEONE", "EPAGETWO"],
    );
    equal(
      mockedCloudfrontClient.commandCalls(ListTagsForResourceCommand).length,
      2,
    );

    const nodeIds: string[] = [];
    for (const entity of CloudfrontScanner.entities ?? []) {
      for await (const node of generateNodesFromEntity(
        pagedConnector,
        pagedContext,
        entity,
      )) {
        nodeIds.push(node.$graph.id);
      }
    }
    same(
      nodeIds.sort(),
      [
        distributionArn("EPAGEONE"),
        distributionArn("EPAGETWO"),
        formatOriginAccessControlNodeId(pagedContext.account, "EOACONE"),
        formatOriginAccessControlNodeId(pagedContext.account, "EOACTWO"),
      ].sort(),
    );
  },
);
