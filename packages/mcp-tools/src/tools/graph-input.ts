import * as z from "zod";

/**
 * Spread into every query tool's input schema. Each call names the snapshot
 * it reads, so the server keeps no session state and a model can compare two
 * snapshots by calling the same tool with each id.
 */
export const graphInput = {
  graph: z
    .string()
    .min(1)
    .max(256)
    .optional()
    .describe(
      "The id of the graph to query, from list_graphs, e.g. prod-20261205143012. Omit it only when there is a single snapshot.",
    ),
};
