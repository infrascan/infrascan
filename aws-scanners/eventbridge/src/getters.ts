import { evaluateSelector, withThrottleRecovery } from "@infrascan/core";
import {
  EventBridgeClient,
  EventBridgeServiceException,
  ListTargetsByRuleCommand,
  ListTargetsByRuleCommandInput,
  ListTargetsByRuleCommandOutput,
  ListRulesCommandInput,
  ListRulesCommandOutput,
} from "@aws-sdk/client-eventbridge";
import type {
  AwsContext,
  Connector,
  GenericState,
  Logger,
  State,
} from "@infrascan/shared-types";
import debug from "debug";

/**
 * ListTargetsByRule needs each rule's name paired with the bus it lives on. The
 * codegen parameter resolver pairs selector results by index, which silently
 * misaligns if any rule omits `EventBusName`, so the pairs are built from the
 * ListRules state directly.
 */
export async function ListTargetsByRule(
  client: EventBridgeClient,
  stateConnector: Connector,
  context: AwsContext,
  logger: Logger = console,
): Promise<void> {
  const getterDebug = debug("eventbridge:ListTargetsByRule");
  const state: GenericState[] = [];
  const label = `eventbridge:ListTargetsByRule in ${context.region}`;
  getterDebug("Fetching state");
  const listRulesState = await evaluateSelector<
    State<ListRulesCommandOutput, ListRulesCommandInput>
  >(
    context.account,
    context.region,
    "EventBridge|ListRules|[]",
    stateConnector,
  );

  const parameterQueue: ListTargetsByRuleCommandInput[] =
    listRulesState.flatMap(
      (rulesState) =>
        rulesState._result.Rules?.filter((rule) => rule.Name != null).map(
          (rule) => ({
            Rule: rule.Name!,
            EventBusName:
              rule.EventBusName ?? rulesState._parameters?.EventBusName,
          }),
        ) ?? [],
    );

  for (const parameters of parameterQueue) {
    let pagingToken: string | undefined;
    let pageCount = 0;
    do {
      const preparedParams: ListTargetsByRuleCommandInput = {
        ...parameters,
        NextToken: pagingToken,
      };
      try {
        const cmd = new ListTargetsByRuleCommand(preparedParams);
        const result: ListTargetsByRuleCommandOutput =
          await withThrottleRecovery(() => client.send(cmd), {
            label,
            logger,
          });
        pageCount += 1;
        state.push({
          _metadata: {
            account: context.account,
            region: context.region,
            timestamp: Date.now(),
          },
          _parameters: preparedParams,
          _result: result,
        });
        pagingToken = result.NextToken;
      } catch (err: unknown) {
        if (err instanceof EventBridgeServiceException) {
          if (err?.$retryable) {
            logger.warn(`${label} failed even after retrying`, err);
          } else {
            logger.warn("Encountered unretryable error", err);
          }
        } else {
          logger.error("Encountered unexpected error", err);
        }
        if (pageCount > 0) {
          logger.warn(
            `Stopped paging ${label} for ${JSON.stringify(
              parameters,
            )} after ${pageCount} page(s), so its results are incomplete.`,
          );
        }
        pagingToken = undefined;
      }
    } while (pagingToken != null);
  }
  getterDebug("Recording state");
  await stateConnector.onServiceScanCompleteCallback(
    context.account,
    context.region,
    "EventBridge",
    "ListTargetsByRule",
    state,
  );
}
