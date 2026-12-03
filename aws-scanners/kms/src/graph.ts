import type {
  AliasListEntry,
  DescribeKeyCommandInput,
  DescribeKeyCommandOutput,
  KeyMetadata,
  ListAliasesCommandInput,
  ListAliasesCommandOutput,
} from "@aws-sdk/client-kms";
import { evaluateSelector, tryNormalizeDateEpoch } from "@infrascan/core";
import type {
  BaseState,
  Serialized,
  State,
  TranslatedEntity,
  WithCallContext,
} from "@infrascan/shared-types";

export interface KeyDetails {
  keyId: string;
  /**
   * e.g. SYMMETRIC_DEFAULT, RSA_2048, ECC_NIST_P256, HMAC_256
   */
  keySpec?: string;
  /**
   * e.g. ENCRYPT_DECRYPT, SIGN_VERIFY, GENERATE_VERIFY_MAC, KEY_AGREEMENT
   */
  keyUsage?: string;
  /**
   * e.g. AWS_KMS, EXTERNAL, AWS_CLOUDHSM, EXTERNAL_KEY_STORE
   */
  origin?: string;
  /**
   * AWS for AWS managed keys, CUSTOMER for customer managed keys
   */
  keyManager?: string;
  keyState?: string;
  enabled?: boolean;
  multiRegion?: boolean;
  encryptionAlgorithms: string[];
  signingAlgorithms: string[];
  keyAgreementAlgorithms: string[];
  /**
   * Alias names (e.g. `alias/my-key`) targeting this key
   */
  aliases: string[];
  aliasArns: string[];
}

export interface KMS {
  key: KeyDetails;
}

export type KeySchema = BaseState<DescribeKeyCommandInput> & KMS;

export type GraphState = KeySchema;

type KeyPage = Serialized<
  State<DescribeKeyCommandOutput, DescribeKeyCommandInput>
>;
type AliasPage = Serialized<
  State<ListAliasesCommandOutput, ListAliasesCommandInput>
>;

type KeyPageWithAliases = State<
  DescribeKeyCommandOutput,
  DescribeKeyCommandInput
> & {
  _aliases: Record<string, AliasListEntry[]>;
};

type KeyWithContext = WithCallContext<KeyMetadata, DescribeKeyCommandInput> & {
  Aliases: AliasListEntry[];
};

export const KeyEntity: TranslatedEntity<
  KeySchema,
  KeyPageWithAliases,
  KeyWithContext
> = {
  version: "0.1.0",
  debugLabel: "kms-key",
  provider: "aws",
  command: "DescribeKey",
  category: "kms",
  subcategory: "key",
  nodeType: "kms-key",
  selector: "KMS|DescribeKey|[]",

  async getState(state, context) {
    const keyPages = await evaluateSelector<KeyPage>(
      context.account,
      context.region,
      KeyEntity.selector,
      state,
    );
    const aliasPages = await evaluateSelector<AliasPage>(
      context.account,
      context.region,
      "KMS|ListAliases|[]",
      state,
    );
    // Aliases are listed account/region wide, so group them by the key they target.
    // Aliases with no TargetKeyId (e.g. AWS managed aliases reserved for services
    // which haven't created their key yet) are dropped.
    const aliasesByKey: Record<string, Serialized<AliasListEntry>[]> = {};
    for (const page of aliasPages) {
      for (const alias of page._result.Aliases ?? []) {
        if (alias.TargetKeyId != null) {
          aliasesByKey[alias.TargetKeyId] = (
            aliasesByKey[alias.TargetKeyId] ?? []
          ).concat(alias);
        }
      }
    }
    return keyPages.map((page) => ({ ...page, _aliases: aliasesByKey }));
  },

  translate(val) {
    const key = val._result.KeyMetadata;
    if (key?.Arn == null || key.KeyId == null) {
      return [];
    }
    return [
      {
        ...key,
        Aliases: val._aliases[key.KeyId] ?? [],
        $metadata: val._metadata,
        $parameters: val._parameters,
      },
    ];
  },

  components: {
    $metadata(val) {
      return {
        version: KeyEntity.version,
        timestamp: val.$metadata.timestamp,
      };
    },

    $graph(val) {
      return {
        id: val.Arn!,
        label: val.Aliases[0]?.AliasName ?? val.KeyId!,
        nodeClass: "informational",
        nodeType: KeyEntity.nodeType,
        parent: `${val.$metadata.account}-${val.$metadata.region}`,
      };
    },

    $source(val) {
      return {
        command: KeyEntity.command,
        parameters: val.$parameters,
      };
    },

    tenant(val) {
      return {
        tenantId: val.$metadata.account,
        provider: KeyEntity.provider,
        partition: val.$metadata.partition,
      };
    },

    location(val) {
      return {
        code: val.$metadata.region,
      };
    },

    resource(val) {
      return {
        id: val.Arn!,
        name: val.Aliases[0]?.AliasName ?? val.KeyId!,
        category: KeyEntity.category,
        subcategory: KeyEntity.subcategory,
        description: val.Description || undefined,
      };
    },

    audit(val) {
      return {
        createdAt: tryNormalizeDateEpoch(val.CreationDate),
      };
    },

    key(val) {
      return {
        keyId: val.KeyId!,
        keySpec: val.KeySpec,
        keyUsage: val.KeyUsage,
        origin: val.Origin,
        keyManager: val.KeyManager,
        keyState: val.KeyState,
        enabled: val.Enabled,
        multiRegion: val.MultiRegion,
        encryptionAlgorithms: val.EncryptionAlgorithms ?? [],
        signingAlgorithms: val.SigningAlgorithms ?? [],
        keyAgreementAlgorithms: val.KeyAgreementAlgorithms ?? [],
        aliases: val.Aliases.map((alias) => alias.AliasName).filter(
          (name): name is string => name != null,
        ),
        aliasArns: val.Aliases.map((alias) => alias.AliasArn).filter(
          (arn): arn is string => arn != null,
        ),
      };
    },
  },
};
