import type {
  CertificateDetail,
  DescribeCertificateCommandInput,
  DescribeCertificateCommandOutput,
} from "@aws-sdk/client-acm";
import { evaluateSelector, tryNormalizeDateEpoch } from "@infrascan/core";
import type {
  BaseState,
  State,
  TranslatedEntity,
  WithCallContext,
} from "@infrascan/shared-types";

export interface CertificateDetails {
  /**
   * AMAZON_ISSUED, IMPORTED or PRIVATE
   */
  type?: string;
  status?: string;
  /**
   * Public key algorithm, e.g. RSA_2048 or EC_prime256v1
   */
  keyAlgorithm?: string;
  /**
   * Signature algorithm, e.g. SHA256WITHRSA
   */
  signatureAlgorithm?: string;
  issuer?: string;
  /**
   * Start of the validity period, as an epoch in milliseconds
   */
  notBefore?: number | null;
  /**
   * End of the validity period, as an epoch in milliseconds
   */
  notAfter?: number | null;
  /**
   * ARNs of the AWS resources currently using the certificate
   */
  inUseBy: string[];
  renewalEligibility?: string;
  /**
   * The service managing the certificate, e.g. CLOUDFRONT
   */
  managedBy?: string;
}

export type ACMCertificateState = BaseState<DescribeCertificateCommandInput> & {
  certificate: CertificateDetails;
};

export type GraphState = ACMCertificateState;

type CertificateWithContext = WithCallContext<
  CertificateDetail,
  DescribeCertificateCommandInput
>;

export const CertificateEntity: TranslatedEntity<
  ACMCertificateState,
  State<DescribeCertificateCommandOutput, DescribeCertificateCommandInput>,
  CertificateWithContext
> = {
  version: "0.1.0",
  debugLabel: "acm-certificate",
  provider: "aws",
  command: "DescribeCertificate",
  category: "acm",
  subcategory: "certificate",
  nodeType: "acm-certificate",
  selector: "ACM|DescribeCertificate|[]",

  getState(state, context) {
    return evaluateSelector(
      context.account,
      context.region,
      CertificateEntity.selector,
      state,
    );
  },

  translate(val) {
    const certificate = val._result.Certificate;
    if (certificate?.CertificateArn == null) {
      return [];
    }
    return [
      {
        ...certificate,
        $metadata: val._metadata,
        $parameters: val._parameters,
      },
    ];
  },

  components: {
    $metadata(val) {
      return {
        version: CertificateEntity.version,
        timestamp: val.$metadata.timestamp,
      };
    },

    $graph(val) {
      return {
        id: val.CertificateArn!,
        label: val.DomainName ?? val.CertificateArn!,
        nodeClass: "informational",
        nodeType: CertificateEntity.nodeType,
        parent: `${val.$metadata.account}-${val.$metadata.region}`,
      };
    },

    $source(val) {
      return {
        command: CertificateEntity.command,
        parameters: val.$parameters,
      };
    },

    tenant(val) {
      return {
        tenantId: val.$metadata.account,
        provider: CertificateEntity.provider,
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
        id: val.CertificateArn!,
        name: val.DomainName ?? val.CertificateArn!,
        category: CertificateEntity.category,
        subcategory: CertificateEntity.subcategory,
      };
    },

    audit(val) {
      // Imported certificates have no CreatedAt, only ImportedAt
      return {
        createdAt: tryNormalizeDateEpoch(val.CreatedAt ?? val.ImportedAt),
      };
    },

    dns(val) {
      const domains = [val.DomainName, ...(val.SubjectAlternativeNames ?? [])];
      return {
        domains: Array.from(
          new Set(domains.filter((domain): domain is string => domain != null)),
        ),
      };
    },

    certificate(val) {
      return {
        type: val.Type,
        status: val.Status,
        keyAlgorithm: val.KeyAlgorithm,
        signatureAlgorithm: val.SignatureAlgorithm,
        issuer: val.Issuer,
        notBefore: tryNormalizeDateEpoch(val.NotBefore),
        notAfter: tryNormalizeDateEpoch(val.NotAfter),
        inUseBy: val.InUseBy ?? [],
        renewalEligibility: val.RenewalEligibility,
        managedBy: val.ManagedBy,
      };
    },
  },
};
