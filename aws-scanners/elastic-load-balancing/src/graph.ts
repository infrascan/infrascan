import type {
  DescribeListenersCommandInput,
  DescribeListenersCommandOutput,
  DescribeLoadBalancersCommandInput,
  DescribeLoadBalancersCommandOutput,
  DescribeSSLPoliciesCommandInput,
  DescribeSSLPoliciesCommandOutput,
  DescribeTargetGroupsCommandInput,
  DescribeTargetGroupsCommandOutput,
  Listener,
  LoadBalancer,
  LoadBalancerTypeEnum,
  SslPolicy,
  TargetGroup,
} from "@aws-sdk/client-elastic-load-balancing-v2";
import { evaluateSelector, tryNormalizeDateEpoch } from "@infrascan/core";
import {
  type TranslatedEntity,
  type BaseState,
  type State,
  type WithCallContext,
  type Serialized,
  type TlsCipher,
  type TlsConfig,
} from "@infrascan/shared-types";

function getPublicIpStatus(val: Serialized<LoadBalancer>) {
  if (val.Scheme === "internet-facing") {
    return "enabled";
  }
  if (val.Scheme === "internal") {
    return "disabled";
  }
  return undefined;
}

function getNodeType(val?: LoadBalancerTypeEnum) {
  if (val === "application") {
    return "application-load-balancer";
  }
  if (val === "network") {
    return "network-load-balancer";
  }
  return "elastic-load-balancer";
}

export interface ElasticLoadBalancerListener {
  arn?: string;
  port?: number;
  /**
   * Protocol clients use to connect to the listener e.g. HTTP, HTTPS, TCP, TLS, UDP, TCP_UDP
   */
  protocol?: string;
  /**
   * Name of the security policy which defines the TLS protocols and ciphers supported by the listener
   */
  sslPolicy?: string;
  /**
   * ARNs of the certificates presented by the listener
   */
  certificates?: string[];
  alpnPolicy?: string[];
  /**
   * The mutual TLS mode of the listener: off, passthrough or verify
   */
  mutualAuthentication?: string;
}

export interface ElasticLoadBalancerTargetGroup {
  arn?: string;
  name?: string;
  /**
   * Protocol used to route traffic from the load balancer to the targets.
   * A protocol of HTTP means the hop between the load balancer and its targets is unencrypted.
   */
  protocol?: string;
  port?: number;
  protocolVersion?: string;
  targetType?: string;
}

export interface ElasticLoadBalancerState {
  type?: LoadBalancerTypeEnum;
  listeners?: ElasticLoadBalancerListener[];
  targetGroups?: ElasticLoadBalancerTargetGroup[];
}

export type ElasticLoadBalancer =
  BaseState<DescribeLoadBalancersCommandInput> & {
    loadBalancer: ElasticLoadBalancerState;
  };
export type GraphState = ElasticLoadBalancer;

type LoadBalancersPage = Serialized<
  State<DescribeLoadBalancersCommandOutput, DescribeLoadBalancersCommandInput>
>;
type ListenersPage = Serialized<
  State<DescribeListenersCommandOutput, DescribeListenersCommandInput>
>;
type TargetGroupsPage = Serialized<
  State<DescribeTargetGroupsCommandOutput, DescribeTargetGroupsCommandInput>
>;
type SSLPoliciesPage = Serialized<
  State<DescribeSSLPoliciesCommandOutput, DescribeSSLPoliciesCommandInput>
>;

type LoadBalancersPageWithContext = State<
  DescribeLoadBalancersCommandOutput,
  DescribeLoadBalancersCommandInput
> & {
  /**
   * Listeners keyed by the ARN of the load balancer they belong to
   */
  _listeners: Record<string, Listener[]>;
  /**
   * Target groups keyed by the ARN of each load balancer routing to them
   */
  _targetGroups: Record<string, TargetGroup[]>;
  /**
   * TLS protocol versions and ciphers supported by each SSL policy, keyed by policy name
   */
  _sslPolicies: Record<string, ResolvedSslPolicy>;
};

type LoadBalancerWithContext = WithCallContext<
  LoadBalancer,
  DescribeLoadBalancersCommandInput
> & {
  Listeners: Listener[];
  TargetGroups: TargetGroup[];
  SslPolicies: Record<string, ResolvedSslPolicy>;
};

/**
 * The TLS protocol versions and cipher suites an SSL policy resolves to
 */
interface ResolvedSslPolicy {
  protocols: string[];
  ciphers: TlsCipher[];
}

function resolveSslPolicy(policy: Serialized<SslPolicy>): ResolvedSslPolicy {
  const ciphers = (policy.Ciphers ?? [])
    .filter((cipher) => cipher.Name != null)
    .map((cipher) => ({ name: cipher.Name!, priority: cipher.Priority }))
    // Order by the server's preference, keeping ciphers without a priority last
    .sort(
      (a, b) =>
        (a.priority ?? Number.MAX_SAFE_INTEGER) -
        (b.priority ?? Number.MAX_SAFE_INTEGER),
    );
  return {
    protocols: policy.SslProtocols ?? [],
    ciphers,
  };
}

const ENCRYPTED_LISTENER_PROTOCOLS = new Set(["HTTPS", "TLS"]);

function isRedirectToHttps(listener: Serialized<Listener>): boolean {
  return (listener.DefaultActions ?? []).some(
    (action) =>
      action.Type === "redirect" && action.RedirectConfig?.Protocol === "HTTPS",
  );
}

/**
 * A listener is considered to require TLS if it terminates TLS itself, or if it
 * is a plaintext HTTP listener whose default action redirects clients to HTTPS.
 */
function listenerRequiresTls(listener: Serialized<Listener>): boolean {
  const terminatesTls =
    listener.Protocol != null &&
    ENCRYPTED_LISTENER_PROTOCOLS.has(listener.Protocol);
  if (terminatesTls) {
    return true;
  }
  return listener.Protocol === "HTTP" && isRedirectToHttps(listener);
}

function getTlsConfig(val: Serialized<LoadBalancerWithContext>): TlsConfig {
  const endpoints = val.Listeners.map((listener) => ({
    port: listener.Port,
    protocol: listener.Protocol,
    policy: listener.SslPolicy,
    protocols:
      listener.SslPolicy != null
        ? val.SslPolicies[listener.SslPolicy]?.protocols
        : undefined,
    ciphers:
      listener.SslPolicy != null
        ? val.SslPolicies[listener.SslPolicy]?.ciphers
        : undefined,
    certificates: (listener.Certificates ?? [])
      .map((cert) => cert.CertificateArn)
      .filter((arn): arn is string => arn != null),
  }));
  return {
    endpoints,
    required:
      val.Listeners.length > 0
        ? val.Listeners.every(listenerRequiresTls)
        : undefined,
  };
}

export const ElasticLoadBalancerEntity: TranslatedEntity<
  ElasticLoadBalancer,
  LoadBalancersPageWithContext,
  LoadBalancerWithContext
> = {
  version: "0.2.0",
  debugLabel: "elastic-load-balancing",
  provider: "aws",
  command: "DescribeLoadBalancers",
  category: "elastic-load-balancing",
  subcategory: "load-balancer",
  nodeType: "elastic-load-balancer",
  selector: "ElasticLoadBalancingV2|DescribeLoadBalancers|[]",

  async getState(state, context) {
    const [loadBalancerPages, listenerPages, targetGroupPages, policyPages] =
      await Promise.all([
        evaluateSelector<LoadBalancersPage>(
          context.account,
          context.region,
          ElasticLoadBalancerEntity.selector,
          state,
        ),
        evaluateSelector<ListenersPage>(
          context.account,
          context.region,
          "ElasticLoadBalancingV2|DescribeListeners|[]",
          state,
        ),
        evaluateSelector<TargetGroupsPage>(
          context.account,
          context.region,
          "ElasticLoadBalancingV2|DescribeTargetGroups|[]",
          state,
        ),
        evaluateSelector<SSLPoliciesPage>(
          context.account,
          context.region,
          "ElasticLoadBalancingV2|DescribeSSLPolicies|[]",
          state,
        ),
      ]);

    const listenersByLoadBalancer: Record<string, Serialized<Listener>[]> = {};
    for (const page of listenerPages) {
      for (const listener of page._result.Listeners ?? []) {
        const lbArn =
          listener.LoadBalancerArn ?? page._parameters?.LoadBalancerArn;
        if (lbArn != null) {
          listenersByLoadBalancer[lbArn] = (
            listenersByLoadBalancer[lbArn] ?? []
          ).concat(listener);
        }
      }
    }

    // Target groups are fetched per load balancer, and can be attached to several,
    // so the same target group may appear in multiple pages. Dedupe by ARN.
    const targetGroupsByLoadBalancer: Record<
      string,
      Map<string, Serialized<TargetGroup>>
    > = {};
    for (const page of targetGroupPages) {
      const pageTargetGroups = (page._result.TargetGroups ?? []).filter(
        (targetGroup) => targetGroup.TargetGroupArn != null,
      );
      for (const targetGroup of pageTargetGroups) {
        const lbArns =
          targetGroup.LoadBalancerArns ??
          (page._parameters?.LoadBalancerArn != null
            ? [page._parameters.LoadBalancerArn]
            : []);
        for (const lbArn of lbArns) {
          const groups = targetGroupsByLoadBalancer[lbArn] ?? new Map();
          groups.set(targetGroup.TargetGroupArn!, targetGroup);
          targetGroupsByLoadBalancer[lbArn] = groups;
        }
      }
    }
    const targetGroups: Record<string, Serialized<TargetGroup>[]> = {};
    for (const [lbArn, groups] of Object.entries(targetGroupsByLoadBalancer)) {
      targetGroups[lbArn] = Array.from(groups.values());
    }

    const sslPolicies: Record<string, ResolvedSslPolicy> = {};
    for (const page of policyPages) {
      for (const policy of page._result.SslPolicies ?? []) {
        if (policy.Name != null) {
          sslPolicies[policy.Name] = resolveSslPolicy(policy);
        }
      }
    }

    return loadBalancerPages.map((page) => ({
      ...page,
      _listeners: listenersByLoadBalancer,
      _targetGroups: targetGroups,
      _sslPolicies: sslPolicies,
    }));
  },

  translate(val) {
    return (val._result.LoadBalancers ?? []).map((loadBalancer) => {
      const lbArn = loadBalancer.LoadBalancerArn;
      return {
        ...loadBalancer,
        Listeners: lbArn != null ? val._listeners[lbArn] ?? [] : [],
        TargetGroups: lbArn != null ? val._targetGroups[lbArn] ?? [] : [],
        SslPolicies: val._sslPolicies,
        $metadata: val._metadata,
        $parameters: val._parameters,
      };
    });
  },

  components: {
    $metadata(val) {
      return {
        version: ElasticLoadBalancerEntity.version,
        timestamp: val.$metadata.timestamp,
      };
    },

    $graph(val) {
      return {
        id: val.LoadBalancerArn!,
        label: val.LoadBalancerName!,
        nodeType: getNodeType(val.Type),
        nodeClass: "visual",
        parent: `${val.$metadata.account}-${val.$metadata.region}`,
      };
    },

    $source(val) {
      return {
        command: ElasticLoadBalancerEntity.command,
        parameters: val.$parameters,
      };
    },

    tenant(val) {
      return {
        tenantId: val.$metadata.account,
        provider: ElasticLoadBalancerEntity.provider,
        partition: val.$metadata.partition,
      };
    },

    location(val) {
      return {
        code: val.$metadata.region,
        zone: val.AvailabilityZones?.map((zone) => zone.ZoneName!),
      };
    },

    resource(val) {
      return {
        id: val.LoadBalancerArn!,
        name: val.LoadBalancerName!,
        category: ElasticLoadBalancerEntity.category,
        subcategory: ElasticLoadBalancerEntity.subcategory,
      };
    },

    audit(val) {
      return {
        createdAt: tryNormalizeDateEpoch(val.CreatedTime),
      };
    },

    dns(val) {
      return {
        domains: val.DNSName != null ? [val.DNSName] : [],
      };
    },

    network(val) {
      return {
        publicIp: {
          status: getPublicIpStatus(val),
        },
        securityGroups: val.SecurityGroups,
        vpc: {
          id: val.VpcId,
        },
        targetSubnets: val.AvailabilityZones?.map((zone) => zone.SubnetId!),
      };
    },

    loadBalancer(val) {
      return {
        type: val.Type,
        listeners: val.Listeners.map((listener) => ({
          arn: listener.ListenerArn,
          port: listener.Port,
          protocol: listener.Protocol,
          sslPolicy: listener.SslPolicy,
          certificates: (listener.Certificates ?? [])
            .map((cert) => cert.CertificateArn)
            .filter((arn): arn is string => arn != null),
          alpnPolicy: listener.AlpnPolicy,
          mutualAuthentication: listener.MutualAuthentication?.Mode,
        })),
        targetGroups: val.TargetGroups.map((targetGroup) => ({
          arn: targetGroup.TargetGroupArn,
          name: targetGroup.TargetGroupName,
          protocol: targetGroup.Protocol,
          port: targetGroup.Port,
          protocolVersion: targetGroup.ProtocolVersion,
          targetType: targetGroup.TargetType,
        })),
      };
    },

    tls(val) {
      return getTlsConfig(val);
    },
  },
};
