import { mkdtempSync } from "fs";
import { env } from "process";
import { join } from "path";
import { tmpdir } from "os";
import t from "tap";
import { mockClient } from "aws-sdk-client-mock";
import { fromProcess } from "@aws-sdk/credential-providers";
import {
  GetHostedZoneCommand,
  ListHostedZonesByNameCommand,
  ListResourceRecordSetsCommand,
} from "@aws-sdk/client-route-53";
import { generateNodesFromEntity } from "@infrascan/core";
import buildFsConnector from "@infrascan/fs-connector";
import Route53Scanner from ".";
import { Route53Record, Route53RecordEntity } from "./graph";
import { HostedZoneState, Route53HostedZoneEntity } from "./hosted-zone";

const stateDirectoryPrefix = "infrascan-test-state-";
const baseDirectory =
  env.DEBUG_STATE != null
    ? stateDirectoryPrefix
    : join(tmpdir(), stateDirectoryPrefix);
const tmpDir = mkdtempSync(baseDirectory);
const connector = buildFsConnector(tmpDir);

t.test(
  "State is pulled correctly from Route53, and formatted as expected",
  async ({ equal, ok, same }) => {
    const testContext = {
      region: "us-east-1",
      account: "0".repeat(8),
    };
    const route53Client = Route53Scanner.getClient(fromProcess(), testContext);

    const mockedRoute53Client = mockClient(route53Client);

    // Mock each of the functions used to pull state
    const hostedZoneId = "00000000000000";
    mockedRoute53Client.on(ListHostedZonesByNameCommand).resolves({
      HostedZones: [
        {
          Id: hostedZoneId,
          Name: "mydomain.com",
          CallerReference: undefined,
        },
      ],
    });

    const cloudfrontRecordName = "cf.mydomain.com";
    const cloudfrontDnsName = "cf-mydomain.cloudfront.net.";
    const elbRecordName = "elb.mydomain.com";
    const elbDnsName = "elb-mydomain.elb.amazonaws.com.";
    const apiGatewayRecordName = "gateway.mydomain.com";
    const apiGatewayDnsName =
      "gateway-mydomain.execute-api.eu-west-1.amazonaws.com.";
    const s3RecordName = "bucket.mydomain.com";
    const s3DnsName = "s3-website-bucket-mydomain.amazonaws.com.";
    mockedRoute53Client.on(ListResourceRecordSetsCommand).resolves({
      ResourceRecordSets: [
        {
          Name: "mydomain.com",
          Type: "CAA",
          TTL: 300,
          ResourceRecords: [
            { Value: '0 issue "amazon.com"' },
            { Value: '0 iodef "mailto:security@mydomain.com"' },
          ],
        },
        {
          Name: cloudfrontRecordName,
          Type: "CAA",
          TTL: 300,
          ResourceRecords: [{ Value: '0 issue "letsencrypt.org"' }],
        },
        {
          Name: cloudfrontRecordName,
          Type: "A",
          AliasTarget: {
            DNSName: cloudfrontDnsName,
            HostedZoneId: hostedZoneId,
            EvaluateTargetHealth: false,
          },
        },
        {
          Name: elbRecordName,
          Type: "A",
          AliasTarget: {
            DNSName: elbDnsName,
            HostedZoneId: hostedZoneId,
            EvaluateTargetHealth: false,
          },
        },
        {
          Name: apiGatewayRecordName,
          Type: "A",
          AliasTarget: {
            DNSName: apiGatewayDnsName,
            HostedZoneId: hostedZoneId,
            EvaluateTargetHealth: false,
          },
        },
        {
          Name: s3RecordName,
          Type: "A",
          AliasTarget: {
            DNSName: s3DnsName,
            HostedZoneId: hostedZoneId,
            EvaluateTargetHealth: false,
          },
        },
      ],
    });

    for (const scannerFn of Route53Scanner.getters) {
      await scannerFn(route53Client, connector, testContext);
    }

    equal(
      mockedRoute53Client.commandCalls(ListHostedZonesByNameCommand).length,
      1,
    );

    // Public hosted zones have no VPC associations to look up
    equal(mockedRoute53Client.commandCalls(GetHostedZoneCommand).length, 0);

    equal(
      mockedRoute53Client.commandCalls(ListResourceRecordSetsCommand).length,
      1,
    );

    const listResourceRecordSets = mockedRoute53Client
      .commandCalls(ListResourceRecordSetsCommand)
      .at(0)?.args;
    equal(listResourceRecordSets?.[0].input.HostedZoneId, hostedZoneId);

    connector.onServiceScanCompleteCallback(
      testContext.account,
      testContext.region,
      "CloudFront",
      "ListDistributions",
      [
        {
          _result: {
            DistributionList: {
              Items: [
                {
                  DomainName: cloudfrontRecordName,
                  ARN: "arn:aws:cloudfront:us-east-1:000000000:distribution/test-dist",
                },
              ],
            },
          },
        },
      ],
    );

    // TODO; have a better way to seed/use fixtures for cross-service edges
    if (Route53Scanner.getEdges != null) {
      const edges = await Route53Scanner.getEdges(connector);
      equal(edges.length, 0);
    }

    equal(Route53Scanner.entities?.length, 2);
    for (const entity of Route53Scanner.entities ?? []) {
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
        equal(node.$source?.command, entity.command);
        equal(node.resource.category, entity.category);
        equal(node.resource.subcategory, entity.subcategory);
        equal(node.dns?.domains.length, 1);
      }
    }

    const zones: HostedZoneState[] = [];
    for await (const node of generateNodesFromEntity(
      connector,
      testContext,
      Route53HostedZoneEntity,
    )) {
      zones.push(node as unknown as HostedZoneState);
    }
    equal(zones.length, 1);
    equal(zones[0].$graph.id, `arn:aws:route53:::hostedzone/${hostedZoneId}`);
    equal(zones[0].$graph.nodeClass, "informational");
    same(zones[0].hostedZone, {
      id: hostedZoneId,
      name: "mydomain.com",
      privateZone: false,
      vpcAssociations: [],
    });

    const nodes: Route53Record[] = [];
    for await (const node of generateNodesFromEntity(
      connector,
      testContext,
      Route53RecordEntity,
    )) {
      nodes.push(node as unknown as Route53Record);
      ok((node as unknown as Route53Record).route53);
      // Records in public hosted zones aren't tied to any VPC
      same((node as unknown as Route53Record).route53.hostedZone, {
        id: hostedZoneId,
        name: "mydomain.com",
        privateZone: false,
      });
    }

    // CAA record sets are folded into the records they govern, rather than emitted as nodes
    equal(nodes.length, 4);
    const findNode = (name: string) =>
      nodes.find((node) => node.$graph.id === name);
    // A CAA record set on the record's own name takes precedence
    same(findNode(cloudfrontRecordName)?.route53.caa, {
      name: cloudfrontRecordName,
      values: ['0 issue "letsencrypt.org"'],
    });
    // Otherwise the closest parent's CAA record set applies
    same(findNode(elbRecordName)?.route53.caa, {
      name: "mydomain.com",
      values: [
        '0 issue "amazon.com"',
        '0 iodef "mailto:security@mydomain.com"',
      ],
    });
  },
);

t.test(
  "No hosted zones returned from ListHostedZonesByNameCommand",
  async ({ equal }) => {
    const testContext = {
      region: "us-east-1",
      account: "0".repeat(8),
    };
    const route53Client = Route53Scanner.getClient(fromProcess(), testContext);

    const mockedRoute53Client = mockClient(route53Client);

    // Mock each of the functions used to pull state
    mockedRoute53Client.on(ListHostedZonesByNameCommand).resolves({
      HostedZones: [],
    });

    for (const scannerFn of Route53Scanner.getters) {
      await scannerFn(route53Client, connector, testContext);
    }

    equal(
      mockedRoute53Client.commandCalls(ListHostedZonesByNameCommand).length,
      1,
    );

    equal(
      mockedRoute53Client.commandCalls(ListResourceRecordSetsCommand).length,
      0,
    );

    // TODO; have a better way to seed/use fixtures for cross-service edges
    if (Route53Scanner.getEdges != null) {
      const edges = await Route53Scanner.getEdges(connector);
      equal(edges.length, 0);
    }
  },
);

t.test(
  "Private hosted zones record the VPCs they are associated with",
  async ({ equal, same }) => {
    const privateConnector = buildFsConnector(mkdtempSync(baseDirectory));
    const testContext = {
      region: "us-east-1",
      account: "1".repeat(12),
    };
    const route53Client = Route53Scanner.getClient(fromProcess(), testContext);
    const mockedRoute53Client = mockClient(route53Client);

    const publicZoneId = "/hostedzone/ZPUBLIC";
    const privateZoneId = "/hostedzone/ZPRIVATE";
    const scannedVpcId = "vpc-scanned";
    const crossAccountVpcId = "vpc-other-account";
    mockedRoute53Client.on(ListHostedZonesByNameCommand).resolves({
      HostedZones: [
        {
          Id: publicZoneId,
          Name: "example.com.",
          CallerReference: "public",
          Config: { PrivateZone: false },
          ResourceRecordSetCount: 3,
        },
        {
          Id: privateZoneId,
          Name: "internal.example.com.",
          CallerReference: "private",
          Config: { PrivateZone: true, Comment: "internal services" },
          ResourceRecordSetCount: 4,
        },
      ],
    });
    mockedRoute53Client
      .on(GetHostedZoneCommand, { Id: privateZoneId })
      .resolves({
        HostedZone: {
          Id: privateZoneId,
          Name: "internal.example.com.",
          CallerReference: "private",
          Config: { PrivateZone: true, Comment: "internal services" },
        },
        VPCs: [
          { VPCId: scannedVpcId, VPCRegion: "us-east-1" },
          { VPCId: crossAccountVpcId, VPCRegion: "eu-west-1" },
        ],
      });
    mockedRoute53Client
      .on(ListResourceRecordSetsCommand, { HostedZoneId: publicZoneId })
      .resolves({
        ResourceRecordSets: [
          {
            Name: "www.example.com.",
            Type: "CNAME",
            TTL: 300,
            ResourceRecords: [{ Value: "example.com" }],
          },
        ],
      });
    mockedRoute53Client
      .on(ListResourceRecordSetsCommand, { HostedZoneId: privateZoneId })
      .resolves({
        ResourceRecordSets: [
          {
            Name: "db.internal.example.com.",
            Type: "A",
            TTL: 60,
            ResourceRecords: [{ Value: "10.0.0.10" }],
          },
        ],
      });

    for (const scannerFn of Route53Scanner.getters) {
      await scannerFn(route53Client, privateConnector, testContext);
    }

    // Only the private zone is looked up
    const getHostedZoneCalls =
      mockedRoute53Client.commandCalls(GetHostedZoneCommand);
    equal(getHostedZoneCalls.length, 1);
    equal(getHostedZoneCalls[0].args[0].input.Id, privateZoneId);
    equal(
      mockedRoute53Client.commandCalls(ListResourceRecordSetsCommand).length,
      2,
    );

    const expectedAssociations = [
      { vpcId: scannedVpcId, region: "us-east-1" },
      { vpcId: crossAccountVpcId, region: "eu-west-1" },
    ];

    const zones: HostedZoneState[] = [];
    for await (const node of generateNodesFromEntity(
      privateConnector,
      testContext,
      Route53HostedZoneEntity,
    )) {
      zones.push(node as unknown as HostedZoneState);
    }
    equal(zones.length, 2);
    const findZone = (id: string) =>
      zones.find(
        (zone) => zone.$graph.id === `arn:aws:route53:::hostedzone/${id}`,
      );
    same(findZone("ZPUBLIC")?.hostedZone, {
      id: "ZPUBLIC",
      name: "example.com.",
      privateZone: false,
      recordCount: 3,
      vpcAssociations: [],
    });
    same(findZone("ZPRIVATE")?.hostedZone, {
      id: "ZPRIVATE",
      name: "internal.example.com.",
      privateZone: true,
      comment: "internal services",
      recordCount: 4,
      vpcAssociations: expectedAssociations,
    });

    const records: Route53Record[] = [];
    for await (const node of generateNodesFromEntity(
      privateConnector,
      testContext,
      Route53RecordEntity,
    )) {
      records.push(node as unknown as Route53Record);
    }
    equal(records.length, 2);
    const findRecord = (name: string) =>
      records.find((record) => record.$graph.id === name);
    same(findRecord("www.example.com.")?.route53.hostedZone, {
      id: "ZPUBLIC",
      name: "example.com.",
      privateZone: false,
    });
    same(findRecord("db.internal.example.com.")?.route53.hostedZone, {
      id: "ZPRIVATE",
      name: "internal.example.com.",
      privateZone: true,
      vpcAssociations: expectedAssociations,
    });

    // Without EC2 state, no VPCs can be linked
    same(await Route53Scanner.getEdges!(privateConnector), []);

    await privateConnector.onServiceScanCompleteCallback(
      testContext.account,
      testContext.region,
      "EC2",
      "DescribeVpcs",
      [{ _result: { Vpcs: [{ VpcId: scannedVpcId }] } }],
    );

    // VPCs in other accounts or regions that weren't scanned are left off the graph
    same(await Route53Scanner.getEdges!(privateConnector), [
      {
        source: "arn:aws:route53:::hostedzone/ZPRIVATE",
        target: scannedVpcId,
        metadata: { label: "internal.example.com." },
      },
    ]);
  },
);

t.test(
  "Hosted zones and record sets are paged on every field of their tokens",
  async ({ equal, same }) => {
    const testContext = {
      region: "us-east-1",
      account: "3".repeat(8),
    };
    const pagedConnector = buildFsConnector(mkdtempSync(baseDirectory));
    const route53Client = Route53Scanner.getClient(fromProcess(), testContext);
    const mockedClient = mockClient(route53Client);

    mockedClient
      .on(ListHostedZonesByNameCommand)
      .resolvesOnce({
        HostedZones: [
          { Id: "/hostedzone/A", Name: "a.com.", CallerReference: "a" },
        ],
        IsTruncated: true,
        MaxItems: 1,
        NextDNSName: "b.com.",
        NextHostedZoneId: "/hostedzone/B",
      })
      .resolvesOnce({
        HostedZones: [
          { Id: "/hostedzone/B", Name: "b.com.", CallerReference: "b" },
        ],
        IsTruncated: false,
        MaxItems: 1,
      });
    mockedClient
      .on(ListResourceRecordSetsCommand, { HostedZoneId: "/hostedzone/A" })
      .resolvesOnce({
        ResourceRecordSets: [{ Name: "a.com.", Type: "A" }],
        IsTruncated: true,
        MaxItems: 1,
        NextRecordName: "www.a.com.",
        NextRecordType: "CNAME",
        NextRecordIdentifier: "blue",
      })
      .resolvesOnce({
        ResourceRecordSets: [{ Name: "www.a.com.", Type: "CNAME" }],
        IsTruncated: false,
        MaxItems: 1,
      });
    mockedClient
      .on(ListResourceRecordSetsCommand, { HostedZoneId: "/hostedzone/B" })
      .resolves({
        ResourceRecordSets: [{ Name: "b.com.", Type: "A" }],
        IsTruncated: false,
        MaxItems: 1,
      });

    for (const scannerFn of Route53Scanner.getters) {
      await scannerFn(route53Client, pagedConnector, testContext);
    }

    const zoneCalls = mockedClient
      .commandCalls(ListHostedZonesByNameCommand)
      .map((call) => call.args[0].input);
    equal(zoneCalls.length, 2);
    equal(zoneCalls[1].DNSName, "b.com.");
    equal(zoneCalls[1].HostedZoneId, "/hostedzone/B");

    const recordCalls = mockedClient
      .commandCalls(ListResourceRecordSetsCommand)
      .map((call) => call.args[0].input);
    equal(recordCalls.length, 3);
    same(
      {
        HostedZoneId: recordCalls[1].HostedZoneId,
        StartRecordName: recordCalls[1].StartRecordName,
        StartRecordType: recordCalls[1].StartRecordType,
        StartRecordIdentifier: recordCalls[1].StartRecordIdentifier,
      },
      {
        HostedZoneId: "/hostedzone/A",
        StartRecordName: "www.a.com.",
        StartRecordType: "CNAME",
        StartRecordIdentifier: "blue",
      },
    );
    equal(recordCalls[2].HostedZoneId, "/hostedzone/B");
    equal(recordCalls[2].StartRecordName, undefined);
  },
);
