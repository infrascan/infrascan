import { mkdtempSync } from "fs";
import { env } from "process";
import { join } from "path";
import { tmpdir } from "os";
import t from "tap";
import { mockClient } from "aws-sdk-client-mock";
import { fromProcess } from "@aws-sdk/credential-providers";
import {
  ListHostedZonesByNameCommand,
  ListResourceRecordSetsCommand,
} from "@aws-sdk/client-route-53";
import { generateNodesFromEntity } from "@infrascan/core";
import buildFsConnector from "@infrascan/fs-connector";
import Route53Scanner from ".";
import { Route53Record } from "./graph";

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

    const nodes: Route53Record[] = [];
    for (const entity of Route53Scanner.entities ?? []) {
      const nodeProducer = generateNodesFromEntity(
        connector,
        testContext,
        entity,
      );
      for await (const node of nodeProducer) {
        nodes.push(node as unknown as Route53Record);
        ok(node.$graph.id);
        ok(node.$graph.label);
        ok(node.$metadata.version);
        equal(node.tenant.tenantId, testContext.account);
        equal(node.tenant.provider, "aws");
        equal(node.$source?.command, entity.command);
        equal(node.resource.category, entity.category);
        equal(node.resource.subcategory, entity.subcategory);
        equal(node.dns?.domains.length, 1);
        ok((node as unknown as Route53Record).route53);
      }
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
