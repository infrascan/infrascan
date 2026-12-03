import { mkdtempSync } from "fs";
import { env } from "process";
import { join } from "path";
import { tmpdir } from "os";
import t from "tap";
import { mockClient } from "aws-sdk-client-mock";
import { fromProcess } from "@aws-sdk/credential-providers";
import {
  DescribeCertificateCommand,
  KeyAlgorithm,
  ListCertificatesCommand,
} from "@aws-sdk/client-acm";
import { generateNodesFromEntity } from "@infrascan/core";
import buildFsConnector from "@infrascan/fs-connector";
import ACMScanner from ".";
import type { GraphState } from "./graph";

const stateDirectoryPrefix = "infrascan-test-state-";
const baseDirectory =
  env.DEBUG_STATE != null
    ? stateDirectoryPrefix
    : join(tmpdir(), stateDirectoryPrefix);

t.test(
  "State is pulled correctly from ACM, and formatted as expected",
  async ({ equal, ok, same }) => {
    const connector = buildFsConnector(mkdtempSync(baseDirectory));
    const testContext = {
      region: "us-east-1",
      account: "0".repeat(12),
    };
    const arnPrefix = `arn:aws:acm:${testContext.region}:${testContext.account}:certificate`;
    const rsaCertArn = `${arnPrefix}/rsa-cert`;
    const ecCertArn = `${arnPrefix}/ec-cert`;
    const importedCertArn = `${arnPrefix}/imported-cert`;
    const loadBalancerArn = `arn:aws:elasticloadbalancing:${testContext.region}:${testContext.account}:loadbalancer/app/web/abc`;
    const distributionArn = `arn:aws:cloudfront::${testContext.account}:distribution/EDFDVBD6EXAMPLE`;

    const client = ACMScanner.getClient(fromProcess(), testContext);
    const mockedClient = mockClient(client);

    // Certificates come back over two pages
    mockedClient
      .on(ListCertificatesCommand, { NextToken: undefined })
      .resolves({
        CertificateSummaryList: [
          { CertificateArn: rsaCertArn, DomainName: "example.com" },
          { CertificateArn: ecCertArn, DomainName: "api.example.com" },
        ],
        NextToken: "page-2",
      });
    mockedClient.on(ListCertificatesCommand, { NextToken: "page-2" }).resolves({
      CertificateSummaryList: [
        { CertificateArn: importedCertArn, DomainName: "legacy.example.com" },
      ],
    });

    mockedClient
      .on(DescribeCertificateCommand, { CertificateArn: rsaCertArn })
      .resolves({
        Certificate: {
          CertificateArn: rsaCertArn,
          DomainName: "example.com",
          SubjectAlternativeNames: ["example.com", "www.example.com"],
          Type: "AMAZON_ISSUED",
          Status: "ISSUED",
          KeyAlgorithm: "RSA_2048",
          SignatureAlgorithm: "SHA256WITHRSA",
          Issuer: "Amazon",
          CreatedAt: new Date("2026-01-01T00:00:00.000Z"),
          NotBefore: new Date("2026-01-01T00:00:00.000Z"),
          NotAfter: new Date("2027-01-31T23:59:59.000Z"),
          InUseBy: [loadBalancerArn, distributionArn],
          RenewalEligibility: "ELIGIBLE",
          ManagedBy: "CLOUDFRONT",
        },
      });
    mockedClient
      .on(DescribeCertificateCommand, { CertificateArn: ecCertArn })
      .resolves({
        Certificate: {
          CertificateArn: ecCertArn,
          DomainName: "api.example.com",
          SubjectAlternativeNames: ["api.example.com"],
          Type: "AMAZON_ISSUED",
          Status: "ISSUED",
          KeyAlgorithm: "EC_prime256v1",
          SignatureAlgorithm: "SHA256WITHECDSA",
          Issuer: "Amazon",
          CreatedAt: new Date("2026-02-01T00:00:00.000Z"),
          InUseBy: [loadBalancerArn],
          RenewalEligibility: "ELIGIBLE",
        },
      });
    mockedClient
      .on(DescribeCertificateCommand, { CertificateArn: importedCertArn })
      .resolves({
        Certificate: {
          CertificateArn: importedCertArn,
          DomainName: "legacy.example.com",
          Type: "IMPORTED",
          Status: "EXPIRED",
          KeyAlgorithm: "RSA_1024",
          SignatureAlgorithm: "SHA1WITHRSA",
          Issuer: "Legacy CA",
          ImportedAt: new Date("2020-06-01T00:00:00.000Z"),
          InUseBy: [],
          RenewalEligibility: "INELIGIBLE",
        },
      });

    for (const scannerFn of ACMScanner.getters) {
      await scannerFn(client, connector, testContext);
    }

    equal(mockedClient.commandCalls(ListCertificatesCommand).length, 2);
    const listCallInputs = mockedClient
      .commandCalls(ListCertificatesCommand)
      .map((call) => call.args[0].input);
    for (const input of listCallInputs) {
      // Without Includes.keyTypes, ListCertificates only returns RSA certificates
      same(
        [...(input.Includes?.keyTypes ?? [])].sort(),
        Object.values(KeyAlgorithm).sort(),
      );
    }
    // Each page must be requested with (and record) its own token, not the last page's
    same(
      listCallInputs.map((input) => input.NextToken),
      [undefined, "page-2"],
    );
    const storedListPages = await connector.getGlobalStateForServiceFunction(
      "ACM",
      "ListCertificates",
    );
    same(
      storedListPages.map(
        (page: { _parameters?: { NextToken?: string } }) =>
          page._parameters?.NextToken,
      ),
      [undefined, "page-2"],
    );

    equal(mockedClient.commandCalls(DescribeCertificateCommand).length, 3);
    same(
      mockedClient
        .commandCalls(DescribeCertificateCommand)
        .map((call) => call.args[0].input.CertificateArn)
        .sort(),
      [ecCertArn, importedCertArn, rsaCertArn].sort(),
    );

    const edges = await ACMScanner.getEdges!(connector);
    const hasEdge = (source: string, target: string) =>
      edges.some((edge) => edge.source === source && edge.target === target);
    equal(edges.length, 3);
    ok(hasEdge(rsaCertArn, loadBalancerArn));
    ok(hasEdge(rsaCertArn, distributionArn));
    ok(hasEdge(ecCertArn, loadBalancerArn));
    equal(edges[0].metadata?.label, "TLS Certificate");

    const nodes: GraphState[] = [];
    for (const entity of ACMScanner.entities ?? []) {
      for await (const node of generateNodesFromEntity(
        connector,
        testContext,
        entity,
      )) {
        ok(node.$graph.id);
        ok(node.$graph.label);
        ok(node.$metadata.version);
        equal(node.$graph.nodeClass, "informational");
        equal(node.$graph.nodeType, "acm-certificate");
        equal(
          node.$graph.parent,
          `${testContext.account}-${testContext.region}`,
        );
        equal(node.tenant.tenantId, testContext.account);
        equal(node.tenant.provider, "aws");
        equal(node.location?.code, testContext.region);
        equal(node.$source?.command, entity.command);
        equal(node.resource.category, "acm");
        equal(node.resource.subcategory, "certificate");
        nodes.push(node as unknown as GraphState);
      }
    }
    equal(nodes.length, 3);

    const rsaCert = nodes.find((node) => node.$graph.id === rsaCertArn)!;
    equal(rsaCert.resource.id, rsaCertArn);
    equal(rsaCert.resource.name, "example.com");
    same(rsaCert.dns?.domains, ["example.com", "www.example.com"]);
    equal(
      rsaCert.audit?.createdAt,
      new Date("2026-01-01T00:00:00.000Z").getTime(),
    );
    same(rsaCert.certificate, {
      type: "AMAZON_ISSUED",
      status: "ISSUED",
      keyAlgorithm: "RSA_2048",
      signatureAlgorithm: "SHA256WITHRSA",
      issuer: "Amazon",
      notBefore: new Date("2026-01-01T00:00:00.000Z").getTime(),
      notAfter: new Date("2027-01-31T23:59:59.000Z").getTime(),
      inUseBy: [loadBalancerArn, distributionArn],
      renewalEligibility: "ELIGIBLE",
      managedBy: "CLOUDFRONT",
    });

    const ecCert = nodes.find((node) => node.$graph.id === ecCertArn)!;
    equal(ecCert.certificate.keyAlgorithm, "EC_prime256v1");
    equal(ecCert.certificate.signatureAlgorithm, "SHA256WITHECDSA");

    const importedCert = nodes.find(
      (node) => node.$graph.id === importedCertArn,
    )!;
    equal(
      importedCert.audit?.createdAt,
      new Date("2020-06-01T00:00:00.000Z").getTime(),
      "imported certificates fall back to ImportedAt",
    );
    same(importedCert.dns?.domains, ["legacy.example.com"]);
    same(importedCert.certificate.inUseBy, []);
    equal(importedCert.certificate.type, "IMPORTED");
    equal(importedCert.certificate.keyAlgorithm, "RSA_1024");
  },
);

t.test("No certificates returned from ListCertificates", async ({ equal }) => {
  const connector = buildFsConnector(mkdtempSync(baseDirectory));
  const testContext = {
    region: "us-east-1",
    account: "0".repeat(12),
  };
  const client = ACMScanner.getClient(fromProcess(), testContext);
  const mockedClient = mockClient(client);

  mockedClient
    .on(ListCertificatesCommand)
    .resolves({ CertificateSummaryList: [] });

  for (const scannerFn of ACMScanner.getters) {
    await scannerFn(client, connector, testContext);
  }

  equal(mockedClient.commandCalls(ListCertificatesCommand).length, 1);
  equal(mockedClient.commandCalls(DescribeCertificateCommand).length, 0);

  const edges = await ACMScanner.getEdges!(connector);
  equal(edges.length, 0);
});
