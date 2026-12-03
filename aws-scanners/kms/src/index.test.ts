import { mkdtempSync } from "fs";
import { env } from "process";
import { join } from "path";
import { tmpdir } from "os";
import t from "tap";
import { mockClient } from "aws-sdk-client-mock";
import { fromProcess } from "@aws-sdk/credential-providers";
import {
  ListKeysCommand,
  DescribeKeyCommand,
  ListAliasesCommand,
  KMSServiceException,
} from "@aws-sdk/client-kms";
import { generateNodesFromEntity } from "@infrascan/core";
import buildFsConnector from "@infrascan/fs-connector";
import type { Logger } from "@infrascan/shared-types";
import KMSScanner from ".";
import { KeyEntity, type KeySchema } from "./graph";

const stateDirectoryPrefix = "infrascan-test-state-";
const baseDirectory =
  env.DEBUG_STATE != null
    ? stateDirectoryPrefix
    : join(tmpdir(), stateDirectoryPrefix);

function buildLogger(): Logger & { warnings: unknown[][] } {
  const warnings: unknown[][] = [];
  return {
    warnings,
    debug: () => {},
    info: () => {},
    warn: (...args: unknown[]) => {
      warnings.push(args);
    },
    error: () => {},
  } as unknown as Logger & { warnings: unknown[][] };
}

t.test(
  "State is pulled correctly from KMS, and formatted as expected",
  async ({ equal, ok, same }) => {
    const connector = buildFsConnector(mkdtempSync(baseDirectory));
    const testContext = {
      region: "us-east-1",
      account: "0".repeat(12),
    };
    const arnPrefix = `arn:aws:kms:${testContext.region}:${testContext.account}`;
    const symmetricKeyId = "1234abcd-12ab-34cd-56ef-1234567890ab";
    const asymmetricKeyId = "0987dcba-09fe-87dc-65ba-ab0987654321";
    const managedKeyId = "abcd1234-ab12-cd34-ef56-abcdef123456";
    const deniedKeyId = "ffff0000-ffff-0000-ffff-000000000000";
    const symmetricKeyArn = `${arnPrefix}:key/${symmetricKeyId}`;
    const asymmetricKeyArn = `${arnPrefix}:key/${asymmetricKeyId}`;
    const managedKeyArn = `${arnPrefix}:key/${managedKeyId}`;
    const deniedKeyArn = `${arnPrefix}:key/${deniedKeyId}`;
    const createdAt = new Date("2026-01-01T00:00:00.000Z");

    const client = KMSScanner.getClient(fromProcess(), testContext);
    const mockedClient = mockClient(client);

    // Keys come back over two pages
    mockedClient.on(ListKeysCommand, { Marker: undefined }).resolves({
      Keys: [
        { KeyId: symmetricKeyId, KeyArn: symmetricKeyArn },
        { KeyId: asymmetricKeyId, KeyArn: asymmetricKeyArn },
      ],
      NextMarker: "page-2",
      Truncated: true,
    });
    mockedClient.on(ListKeysCommand, { Marker: "page-2" }).resolves({
      Keys: [
        { KeyId: managedKeyId, KeyArn: managedKeyArn },
        { KeyId: deniedKeyId, KeyArn: deniedKeyArn },
      ],
      Truncated: false,
    });

    mockedClient.on(DescribeKeyCommand, { KeyId: symmetricKeyId }).resolves({
      KeyMetadata: {
        AWSAccountId: testContext.account,
        KeyId: symmetricKeyId,
        Arn: symmetricKeyArn,
        CreationDate: createdAt,
        Enabled: true,
        Description: "Application data key",
        KeyUsage: "ENCRYPT_DECRYPT",
        KeyState: "Enabled",
        Origin: "AWS_KMS",
        KeyManager: "CUSTOMER",
        KeySpec: "SYMMETRIC_DEFAULT",
        CustomerMasterKeySpec: "SYMMETRIC_DEFAULT",
        EncryptionAlgorithms: ["SYMMETRIC_DEFAULT"],
        MultiRegion: false,
      },
    });
    mockedClient.on(DescribeKeyCommand, { KeyId: asymmetricKeyId }).resolves({
      KeyMetadata: {
        AWSAccountId: testContext.account,
        KeyId: asymmetricKeyId,
        Arn: asymmetricKeyArn,
        CreationDate: createdAt,
        Enabled: true,
        Description: "",
        KeyUsage: "SIGN_VERIFY",
        KeyState: "Enabled",
        Origin: "AWS_KMS",
        KeyManager: "CUSTOMER",
        KeySpec: "RSA_2048",
        CustomerMasterKeySpec: "RSA_2048",
        SigningAlgorithms: ["RSASSA_PSS_SHA_256", "RSASSA_PKCS1_V1_5_SHA_256"],
        MultiRegion: false,
      },
    });
    mockedClient.on(DescribeKeyCommand, { KeyId: managedKeyId }).resolves({
      KeyMetadata: {
        AWSAccountId: testContext.account,
        KeyId: managedKeyId,
        Arn: managedKeyArn,
        CreationDate: createdAt,
        Enabled: true,
        Description:
          "Default key that protects my SQS messages when no other key is defined",
        KeyUsage: "ENCRYPT_DECRYPT",
        KeyState: "Enabled",
        Origin: "AWS_KMS",
        KeyManager: "AWS",
        KeySpec: "SYMMETRIC_DEFAULT",
        EncryptionAlgorithms: ["SYMMETRIC_DEFAULT"],
        MultiRegion: false,
      },
    });
    // Key policy doesn't delegate DescribeKey to IAM
    mockedClient.on(DescribeKeyCommand, { KeyId: deniedKeyId }).rejects(
      new KMSServiceException({
        name: "AccessDeniedException",
        $fault: "client",
        $metadata: {},
        message: "User is not authorized to perform: kms:DescribeKey",
      }),
    );

    mockedClient.on(ListAliasesCommand, { Marker: undefined }).resolves({
      Aliases: [
        {
          AliasName: "alias/app-data",
          AliasArn: `${arnPrefix}:alias/app-data`,
          TargetKeyId: symmetricKeyId,
        },
        {
          AliasName: "alias/app-data-legacy",
          AliasArn: `${arnPrefix}:alias/app-data-legacy`,
          TargetKeyId: symmetricKeyId,
        },
        // AWS managed alias with no key created yet
        {
          AliasName: "alias/aws/dynamodb",
          AliasArn: `${arnPrefix}:alias/aws/dynamodb`,
        },
      ],
      NextMarker: "alias-page-2",
      Truncated: true,
    });
    mockedClient.on(ListAliasesCommand, { Marker: "alias-page-2" }).resolves({
      Aliases: [
        {
          AliasName: "alias/aws/sqs",
          AliasArn: `${arnPrefix}:alias/aws/sqs`,
          TargetKeyId: managedKeyId,
        },
      ],
      Truncated: false,
    });

    const logger = buildLogger();
    for (const scannerFn of KMSScanner.getters) {
      await scannerFn(client, connector, testContext, logger);
    }

    equal(mockedClient.commandCalls(ListKeysCommand).length, 2);
    equal(mockedClient.commandCalls(DescribeKeyCommand).length, 4);
    equal(mockedClient.commandCalls(ListAliasesCommand).length, 2);
    same(
      mockedClient
        .commandCalls(DescribeKeyCommand)
        .map((call) => call.args[0].input.KeyId),
      [symmetricKeyId, asymmetricKeyId, managedKeyId, deniedKeyId],
    );
    equal(
      mockedClient.commandCalls(ListKeysCommand)[1]?.args[0].input.Marker,
      "page-2",
    );
    equal(
      mockedClient.commandCalls(ListAliasesCommand)[1]?.args[0].input.Marker,
      "alias-page-2",
    );
    equal(logger.warnings.length, 1);

    const nodes: KeySchema[] = [];
    for (const entity of KMSScanner.entities ?? []) {
      for await (const node of generateNodesFromEntity(
        connector,
        testContext,
        entity,
      )) {
        nodes.push(node as unknown as KeySchema);
      }
    }

    equal(nodes.length, 3);
    for (const node of nodes) {
      ok(node.$metadata.version);
      equal(node.$graph.nodeClass, "informational");
      equal(node.$graph.nodeType, KeyEntity.nodeType);
      equal(node.$graph.parent, `${testContext.account}-${testContext.region}`);
      equal(node.tenant.tenantId, testContext.account);
      equal(node.tenant.provider, "aws");
      equal(node.location?.code, testContext.region);
      equal(node.$source?.command, KeyEntity.command);
      equal(node.resource.category, "kms");
      equal(node.resource.subcategory, "key");
      equal(node.audit?.createdAt, createdAt.getTime());
    }

    const symmetric = nodes.find((node) => node.$graph.id === symmetricKeyArn);
    ok(symmetric);
    equal(symmetric?.resource.id, symmetricKeyArn);
    equal(symmetric?.resource.name, "alias/app-data");
    equal(symmetric?.$graph.label, "alias/app-data");
    equal(symmetric?.resource.description, "Application data key");
    same(symmetric?.key, {
      keyId: symmetricKeyId,
      keySpec: "SYMMETRIC_DEFAULT",
      keyUsage: "ENCRYPT_DECRYPT",
      origin: "AWS_KMS",
      keyManager: "CUSTOMER",
      keyState: "Enabled",
      enabled: true,
      multiRegion: false,
      encryptionAlgorithms: ["SYMMETRIC_DEFAULT"],
      signingAlgorithms: [],
      keyAgreementAlgorithms: [],
      aliases: ["alias/app-data", "alias/app-data-legacy"],
      aliasArns: [
        `${arnPrefix}:alias/app-data`,
        `${arnPrefix}:alias/app-data-legacy`,
      ],
    });

    const asymmetric = nodes.find(
      (node) => node.$graph.id === asymmetricKeyArn,
    );
    ok(asymmetric);
    // No alias, so fall back to the key id
    equal(asymmetric?.resource.name, asymmetricKeyId);
    equal(asymmetric?.$graph.label, asymmetricKeyId);
    equal(asymmetric?.resource.description, undefined);
    same(asymmetric?.key, {
      keyId: asymmetricKeyId,
      keySpec: "RSA_2048",
      keyUsage: "SIGN_VERIFY",
      origin: "AWS_KMS",
      keyManager: "CUSTOMER",
      keyState: "Enabled",
      enabled: true,
      multiRegion: false,
      encryptionAlgorithms: [],
      signingAlgorithms: ["RSASSA_PSS_SHA_256", "RSASSA_PKCS1_V1_5_SHA_256"],
      keyAgreementAlgorithms: [],
      aliases: [],
      aliasArns: [],
    });

    const managed = nodes.find((node) => node.$graph.id === managedKeyArn);
    ok(managed);
    equal(managed?.resource.name, "alias/aws/sqs");
    equal(managed?.key.keyManager, "AWS");
    same(managed?.key.aliases, ["alias/aws/sqs"]);
    same(managed?.key.aliasArns, [`${arnPrefix}:alias/aws/sqs`]);

    ok(!nodes.some((node) => node.$graph.id === deniedKeyArn));
  },
);

t.test("No keys returned from ListKeysCommand", async ({ equal }) => {
  const connector = buildFsConnector(mkdtempSync(baseDirectory));
  const testContext = {
    region: "us-east-1",
    account: "0".repeat(12),
  };
  const client = KMSScanner.getClient(fromProcess(), testContext);
  const mockedClient = mockClient(client);

  mockedClient.on(ListKeysCommand).resolves({ Keys: [], Truncated: false });
  mockedClient
    .on(ListAliasesCommand)
    .resolves({ Aliases: [], Truncated: false });

  for (const scannerFn of KMSScanner.getters) {
    await scannerFn(client, connector, testContext);
  }

  equal(mockedClient.commandCalls(ListKeysCommand).length, 1);
  equal(mockedClient.commandCalls(DescribeKeyCommand).length, 0);
  equal(mockedClient.commandCalls(ListAliasesCommand).length, 1);

  let nodeCount = 0;
  for await (const node of generateNodesFromEntity(
    connector,
    testContext,
    KeyEntity,
  )) {
    if (node) nodeCount += 1;
  }
  equal(nodeCount, 0);
});
