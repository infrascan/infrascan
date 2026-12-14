import { GraphTranslationSchema, type View } from "@infrascan/mcp-tools";
import { z } from "zod";
import { ENVIRONMENT_PATTERN, ENVIRONMENT_RULE } from "./names";

/**
 * View names become part of graph ids, so they follow the rule for
 * environment names.
 */
const NameSchema = z
  .string()
  .regex(ENVIRONMENT_PATTERN, `Use ${ENVIRONMENT_RULE}`);

/**
 * A views.json in an environment's folder: the views of the environment's
 * latest snapshot that `infrascan mcp` serves.
 */
const ViewsFileSchema = z
  .strictObject({
    views: z.array(
      z.strictObject({
        name: NameSchema,
        translations: z.array(GraphTranslationSchema),
      }),
    ),
  })
  .check((ctx) => {
    const seen = new Set<string>();
    ctx.value.views.forEach(({ name }, index) => {
      if (seen.has(name)) {
        ctx.issues.push({
          code: "custom",
          message: `Another view is named ${name}: names must be unique`,
          input: name,
          path: ["views", index, "name"],
        });
      }
      seen.add(name);
    });
  });

/** The views in a parsed views.json, throwing an error which lists every problem found. */
export function validateViewsFile(file: unknown): View[] {
  const result = ViewsFileSchema.safeParse(file);
  if (!result.success) throw new Error(z.prettifyError(result.error));
  return result.data.views;
}
