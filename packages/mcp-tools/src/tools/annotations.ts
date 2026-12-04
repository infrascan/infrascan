import type { ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";

/**
 * Every tool reads one immutable, in-memory graph: it changes nothing, gives
 * the same answer for the same arguments, and reaches no outside system.
 */
export const READ_ONLY_ANNOTATIONS: ToolAnnotations = {
  readOnlyHint: true,
  idempotentHint: true,
  openWorldHint: false,
};
