import * as z from "zod";
import { Minimatch } from "minimatch";
import type { TaskGraphState } from "@infrascan/aws-ecs-scanner";
import type { BaseState } from "@infrascan/shared-types";

/**
 * Narrows a node to an ECS task, whose container network interfaces carry
 * addresses that are not on the node's top-level network component.
 */
export function isECSTaskNode(
  node: BaseState<unknown>,
): node is TaskGraphState {
  return (
    "ecs" in node &&
    node.ecs != null &&
    typeof node.ecs === "object" &&
    "task" in node.ecs &&
    node.ecs.task != null &&
    typeof node.ecs.task === "object"
  );
}

export const supportedMatchersSchema = z.enum(["exact", "glob", "regex"]);
export type SupportedMatchers = z.infer<typeof supportedMatchersSchema>;
export function buildFlexibleMatcher(
  type: SupportedMatchers,
  name: string,
): (val: string) => boolean {
  if (type === "exact") {
    return (val: string) => val === name;
  }
  if (type === "glob") {
    // Parsed once, not for every value it is tested against.
    const glob = new Minimatch(name);
    return (val: string) => glob.match(val);
  }
  if (type === "regex") {
    const regex = new RegExp(name);
    return (val: string) => regex.test(val);
  }
  throw new Error("Invalid type received");
}
