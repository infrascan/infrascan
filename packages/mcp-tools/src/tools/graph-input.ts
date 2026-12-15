import * as z from "zod";
import { NameSchema } from "../translations";

const environmentField = z
  .string()
  .min(1)
  .max(64)
  .describe("The environment, e.g. prod, from list_graphs.");

/**
 * GraphSelectorSchema
 *
 * Names the graph a query tool reads. The model says which kind of graph it
 * means with `type`, so the server never has to work it out from an id:
 *
 * - `snapshot`: one scan, by its id. It never changes.
 * - `view`: a saved view, by environment and name. It follows the view's
 *   latest version over the environment's latest snapshot, so it keeps
 *   working when the view is overwritten or the environment is scanned again.
 * - `pinned_view`: one build of a view, by the id list_graphs gives it. It
 *   always shows that build, but can stop resolving once the view changes or
 *   the environment is scanned again.
 */
export const GraphSelectorSchema = z
  .discriminatedUnion("type", [
    z.strictObject({
      type: z.literal("snapshot"),
      id: z
        .string()
        .min(1)
        .max(256)
        .regex(/^[^~]+$/, "A snapshot id has no ~: for a view, use type view")
        .describe(
          "A snapshot's id from list_graphs, e.g. prod-20261205143012.",
        ),
    }),
    z.strictObject({
      type: z.literal("view"),
      environment: environmentField,
      name: NameSchema.describe(
        "The view's name, from list_graphs, e.g. no-pr-previews.",
      ),
    }),
    z.strictObject({
      type: z.literal("pinned_view"),
      id: z
        .string()
        .min(1)
        .max(256)
        .regex(
          /^[^~]+~[a-z0-9-]+@v[1-9][0-9]*$/,
          "A pinned view id is <snapshot id>~<name>@v<version>, from list_graphs",
        )
        .describe(
          "A view's id from list_graphs, e.g. prod-20261205143012~no-pr-previews@v2.",
        ),
    }),
  ])
  .describe(
    'The graph to query. A snapshot: { "type": "snapshot", "id": "prod-20261205143012" }. A saved view, at its latest version over the latest snapshot: { "type": "view", "environment": "prod", "name": "no-pr-previews" }; use this to read a view. One exact build of a view, which can stop resolving once the view changes or the environment is scanned again: { "type": "pinned_view", "id": "prod-20261205143012~no-pr-previews@v2" }. Take the values from list_graphs.',
  );

/** The graph a query tool reads: a snapshot, a view by name, or a pinned view. */
export type GraphSelector = z.infer<typeof GraphSelectorSchema>;

/**
 * Spread into every query tool's input schema. Each call names the graph it
 * reads, so the server keeps no session state and a model can compare two
 * graphs by calling the same tool with each.
 */
export const graphInput = { graph: GraphSelectorSchema };
