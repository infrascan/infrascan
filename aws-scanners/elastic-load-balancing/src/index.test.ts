import { mkdtempSync } from "fs";
import { env } from "process";
import { join } from "path";
import { tmpdir } from "os";
import t from "tap";
import { mockClient } from "aws-sdk-client-mock";
import { fromProcess } from "@aws-sdk/credential-providers";
import {
  DescribeLoadBalancersCommand,
  DescribeTargetGroupsCommand,
  DescribeListenersCommand,
  DescribeRulesCommand,
  DescribeSSLPoliciesCommand,
} from "@aws-sdk/client-elastic-load-balancing-v2";
import { generateNodesFromEntity } from "@infrascan/core";
import buildFsConnector from "@infrascan/fs-connector";
import ElasticLoadBalancingScanner from ".";

const stateDirectoryPrefix = "infrascan-test-state-";
const baseDirectory =
  env.DEBUG_STATE != null
    ? stateDirectoryPrefix
    : join(tmpdir(), stateDirectoryPrefix);
const tmpDir = mkdtempSync(baseDirectory);
const connector = buildFsConnector(tmpDir);

t.test(
  "State is pulled correctly from Elastic Load Balancing, and formatted as expected",
  async ({ ok, equal, same }) => {
    const testContext = {
      region: "us-east-1",
      account: "0".repeat(8),
    };
    const elbClient = ElasticLoadBalancingScanner.getClient(
      fromProcess(),
      testContext,
    );

    const mockedElbClient = mockClient(elbClient);

    // Mock each of the functions used to pull state
    const elbName = "test-lb";
    const elbArn = `arn:aws:elasticloadbalancing:${testContext.region}:${testContext.account}:loadbalancer/app/${elbName}/00000000000`;
    mockedElbClient.on(DescribeLoadBalancersCommand).resolves({
      LoadBalancers: [
        {
          LoadBalancerArn: elbArn,
          DNSName: `${elbName}-0000000000.${testContext.region}.elb.amazonaws.com`,
          LoadBalancerName: elbName,
        },
      ],
    });

    const targetGroupName = "test-target-group";
    const targetGroupArn = `arn:aws:elasticloadbalancing:${testContext.region}:${testContext.account}:targetgroup/${targetGroupName}/000000000000`;
    mockedElbClient.on(DescribeTargetGroupsCommand).resolves({
      TargetGroups: [
        {
          TargetGroupArn: targetGroupArn,
          TargetGroupName: targetGroupName,
          LoadBalancerArns: [elbArn],
          Protocol: "HTTP",
          Port: 8080,
          ProtocolVersion: "HTTP1",
          TargetType: "ip",
        },
      ],
    });

    const listenerArn = `arn:aws:elasticloadbalancing:${testContext.region}:${testContext.account}:listener/app/${elbName}/00000000000/11111111111`;
    const redirectListenerArn = `arn:aws:elasticloadbalancing:${testContext.region}:${testContext.account}:listener/app/${elbName}/00000000000/33333333333`;
    const certificateArn = `arn:aws:acm:${testContext.region}:${testContext.account}:certificate/00000000-0000-0000-0000-000000000000`;
    const sslPolicyName = "ELBSecurityPolicy-TLS13-1-2-2021-06";
    mockedElbClient.on(DescribeListenersCommand).resolves({
      Listeners: [
        {
          ListenerArn: listenerArn,
          LoadBalancerArn: elbArn,
          Port: 443,
          Protocol: "HTTPS",
          SslPolicy: sslPolicyName,
          Certificates: [{ CertificateArn: certificateArn }],
          AlpnPolicy: ["HTTP2Preferred"],
          MutualAuthentication: { Mode: "off" },
          DefaultActions: [{ Type: "forward", TargetGroupArn: targetGroupArn }],
        },
        {
          ListenerArn: redirectListenerArn,
          LoadBalancerArn: elbArn,
          Port: 80,
          Protocol: "HTTP",
          DefaultActions: [
            {
              Type: "redirect",
              RedirectConfig: {
                Protocol: "HTTPS",
                Port: "443",
                StatusCode: "HTTP_301",
              },
            },
          ],
        },
      ],
    });

    mockedElbClient.on(DescribeSSLPoliciesCommand).resolves({
      SslPolicies: [
        {
          Name: sslPolicyName,
          SslProtocols: ["TLSv1.2", "TLSv1.3"],
          // Returned out of preference order to check they're sorted by priority
          Ciphers: [
            { Name: "ECDHE-RSA-AES128-GCM-SHA256", Priority: 3 },
            { Name: "TLS_AES_128_GCM_SHA256", Priority: 1 },
            { Name: "TLS_AES_256_GCM_SHA384", Priority: 2 },
          ],
        },
        {
          Name: "ELBSecurityPolicy-2016-08",
          SslProtocols: ["TLSv1", "TLSv1.1", "TLSv1.2"],
        },
      ],
    });

    const listenerRuleArn = `arn:aws:elasticloadbalancing:${testContext.region}:${testContext.account}:listener-rule/app/${elbName}/00000000000/11111111111/2222222222`;
    mockedElbClient.on(DescribeRulesCommand).resolves({
      Rules: [
        {
          RuleArn: listenerRuleArn,
        },
      ],
    });

    for (const scannerFn of ElasticLoadBalancingScanner.getters) {
      await scannerFn(elbClient, connector, testContext);
    }

    equal(mockedElbClient.commandCalls(DescribeLoadBalancersCommand).length, 1);
    equal(mockedElbClient.commandCalls(DescribeTargetGroupsCommand).length, 1);
    equal(mockedElbClient.commandCalls(DescribeListenersCommand).length, 1);
    equal(mockedElbClient.commandCalls(DescribeRulesCommand).length, 2);
    equal(mockedElbClient.commandCalls(DescribeSSLPoliciesCommand).length, 1);

    const describeTargetGroupsArgs = mockedElbClient
      .commandCalls(DescribeTargetGroupsCommand)
      .at(0)?.args;
    equal(describeTargetGroupsArgs?.[0].input.LoadBalancerArn, elbArn);

    const describeListenersArgs = mockedElbClient
      .commandCalls(DescribeListenersCommand)
      .at(0)?.args;
    equal(describeListenersArgs?.[0].input.LoadBalancerArn, elbArn);

    const describeRulesArgs = mockedElbClient
      .commandCalls(DescribeRulesCommand)
      .at(0)?.args;
    equal(describeRulesArgs?.[0].input.ListenerArn, listenerArn);

    let nodeCount = 0;
    for (const entity of ElasticLoadBalancingScanner.entities ?? []) {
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
        ok(node.location?.code);
        equal(node.$source?.command, entity.command);
        equal(node.resource.category, entity.category);
        equal(node.resource.subcategory, entity.subcategory);
        equal(node.dns?.domains.length, 1);

        nodeCount += 1;
        same(node.loadBalancer.listeners, [
          {
            arn: listenerArn,
            port: 443,
            protocol: "HTTPS",
            sslPolicy: sslPolicyName,
            certificates: [certificateArn],
            alpnPolicy: ["HTTP2Preferred"],
            mutualAuthentication: "off",
          },
          {
            arn: redirectListenerArn,
            port: 80,
            protocol: "HTTP",
            sslPolicy: undefined,
            certificates: [],
            alpnPolicy: undefined,
            mutualAuthentication: undefined,
          },
        ]);
        same(node.loadBalancer.targetGroups, [
          {
            arn: targetGroupArn,
            name: targetGroupName,
            protocol: "HTTP",
            port: 8080,
            protocolVersion: "HTTP1",
            targetType: "ip",
          },
        ]);
        // The HTTP listener redirects to HTTPS, so TLS is still required
        equal(node.tls?.required, true);
        same(node.tls?.endpoints, [
          {
            port: 443,
            protocol: "HTTPS",
            policy: sslPolicyName,
            protocols: ["TLSv1.2", "TLSv1.3"],
            ciphers: [
              { name: "TLS_AES_128_GCM_SHA256", priority: 1 },
              { name: "TLS_AES_256_GCM_SHA384", priority: 2 },
              { name: "ECDHE-RSA-AES128-GCM-SHA256", priority: 3 },
            ],
            certificates: [certificateArn],
          },
          {
            port: 80,
            protocol: "HTTP",
            policy: undefined,
            protocols: undefined,
            ciphers: undefined,
            certificates: [],
          },
        ]);
      }
    }
    equal(nodeCount, 1);
  },
);

t.test(
  "Plaintext listeners which do not redirect to HTTPS mark TLS as not required",
  async ({ equal, same }) => {
    const testContext = {
      region: "us-east-1",
      account: "0".repeat(8),
    };
    const elbClient = ElasticLoadBalancingScanner.getClient(
      fromProcess(),
      testContext,
    );

    const mockedElbClient = mockClient(elbClient);

    const elbName = "test-plaintext-lb";
    const elbArn = `arn:aws:elasticloadbalancing:${testContext.region}:${testContext.account}:loadbalancer/app/${elbName}/00000000000`;
    mockedElbClient.on(DescribeLoadBalancersCommand).resolves({
      LoadBalancers: [
        {
          LoadBalancerArn: elbArn,
          DNSName: `${elbName}-0000000000.${testContext.region}.elb.amazonaws.com`,
          LoadBalancerName: elbName,
        },
      ],
    });
    mockedElbClient.on(DescribeTargetGroupsCommand).resolves({
      TargetGroups: [],
    });

    const sslPolicyName = "ELBSecurityPolicy-TLS13-1-2-2021-06";
    mockedElbClient.on(DescribeListenersCommand).resolves({
      Listeners: [
        {
          ListenerArn: `arn:aws:elasticloadbalancing:${testContext.region}:${testContext.account}:listener/app/${elbName}/00000000000/11111111111`,
          LoadBalancerArn: elbArn,
          Port: 443,
          Protocol: "HTTPS",
          SslPolicy: sslPolicyName,
        },
        {
          ListenerArn: `arn:aws:elasticloadbalancing:${testContext.region}:${testContext.account}:listener/app/${elbName}/00000000000/22222222222`,
          LoadBalancerArn: elbArn,
          Port: 80,
          Protocol: "HTTP",
          DefaultActions: [{ Type: "forward" }],
        },
      ],
    });
    mockedElbClient.on(DescribeRulesCommand).resolves({ Rules: [] });
    // Policy is not returned by DescribeSSLPolicies, so protocols can't be resolved
    mockedElbClient.on(DescribeSSLPoliciesCommand).resolves({
      SslPolicies: [],
    });

    for (const scannerFn of ElasticLoadBalancingScanner.getters) {
      await scannerFn(elbClient, connector, testContext);
    }

    let nodeCount = 0;
    for (const entity of ElasticLoadBalancingScanner.entities ?? []) {
      const nodeProducer = generateNodesFromEntity(
        connector,
        testContext,
        entity,
      );
      for await (const node of nodeProducer) {
        nodeCount += 1;
        equal(node.tls?.required, false);
        equal(node.tls?.endpoints.length, 2);
        equal(node.tls?.endpoints[0].policy, sslPolicyName);
        equal(node.tls?.endpoints[0].protocols, undefined);
        equal(node.tls?.endpoints[0].ciphers, undefined);
        same(node.loadBalancer.targetGroups, []);
      }
    }
    equal(nodeCount, 1);
  },
);

t.test(
  "No Load Balancers returned from DescribeLoadBalancersCommand",
  async ({ equal }) => {
    const testContext = {
      region: "us-east-1",
      account: "0".repeat(8),
    };
    const elbClient = ElasticLoadBalancingScanner.getClient(
      fromProcess(),
      testContext,
    );

    const mockedElbClient = mockClient(elbClient);

    // Mock each of the functions used to pull state
    mockedElbClient.on(DescribeLoadBalancersCommand).resolves({
      LoadBalancers: [],
    });
    mockedElbClient.on(DescribeSSLPoliciesCommand).resolves({
      SslPolicies: [],
    });

    for (const scannerFn of ElasticLoadBalancingScanner.getters) {
      await scannerFn(elbClient, connector, testContext);
    }

    equal(mockedElbClient.commandCalls(DescribeLoadBalancersCommand).length, 1);
    equal(mockedElbClient.commandCalls(DescribeTargetGroupsCommand).length, 0);
    equal(mockedElbClient.commandCalls(DescribeListenersCommand).length, 0);
    equal(mockedElbClient.commandCalls(DescribeRulesCommand).length, 0);
  },
);

t.test(
  "No Listeners returned from DescribeListenersCommand",
  async ({ equal, same }) => {
    const testContext = {
      region: "us-east-1",
      account: "0".repeat(8),
    };
    const elbClient = ElasticLoadBalancingScanner.getClient(
      fromProcess(),
      testContext,
    );

    const mockedElbClient = mockClient(elbClient);

    // Mock each of the functions used to pull state
    const elbName = "test-lb";
    const elbArn = `arn:aws:elasticloadbalancing:${testContext.region}:${testContext.account}:loadbalancer/app/${elbName}/00000000000`;
    mockedElbClient.on(DescribeLoadBalancersCommand).resolves({
      LoadBalancers: [
        {
          LoadBalancerArn: elbArn,
          DNSName: `${elbName}-0000000000.${testContext.region}.elb.amazonaws.com`,
          LoadBalancerName: elbName,
        },
      ],
    });

    const targetGroupName = "test-target-group";
    const targetGroupArn = `arn:aws:elasticloadbalancing:${testContext.region}:${testContext.account}:targetgroup/${targetGroupName}/000000000000`;
    mockedElbClient.on(DescribeTargetGroupsCommand).resolves({
      TargetGroups: [
        {
          TargetGroupArn: targetGroupArn,
          TargetGroupName: targetGroupName,
        },
      ],
    });

    mockedElbClient.on(DescribeListenersCommand).resolves({
      Listeners: [],
    });
    mockedElbClient.on(DescribeSSLPoliciesCommand).resolves({
      SslPolicies: [],
    });

    for (const scannerFn of ElasticLoadBalancingScanner.getters) {
      await scannerFn(elbClient, connector, testContext);
    }

    equal(mockedElbClient.commandCalls(DescribeLoadBalancersCommand).length, 1);
    equal(mockedElbClient.commandCalls(DescribeTargetGroupsCommand).length, 1);
    equal(mockedElbClient.commandCalls(DescribeListenersCommand).length, 1);
    equal(mockedElbClient.commandCalls(DescribeRulesCommand).length, 0);

    let nodeCount = 0;
    for (const entity of ElasticLoadBalancingScanner.entities ?? []) {
      const nodeProducer = generateNodesFromEntity(
        connector,
        testContext,
        entity,
      );
      for await (const node of nodeProducer) {
        nodeCount += 1;
        same(node.loadBalancer.listeners, []);
        // Target groups are joined via the page's LoadBalancerArn parameter
        // when the target group doesn't report its LoadBalancerArns
        equal(node.loadBalancer.targetGroups?.[0].arn, targetGroupArn);
        same(node.tls?.endpoints, []);
        equal(node.tls?.required, undefined);
      }
    }
    equal(nodeCount, 1);
  },
);
