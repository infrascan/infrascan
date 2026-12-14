import type { View } from "@infrascan/mcp-tools";
import { z } from "zod";
import { ENVIRONMENT_PATTERN, ENVIRONMENT_RULE } from "./names";

/**
 * View names and rule ids become part of graph and node ids, so they follow
 * the rule for environment names.
 */
const NameSchema = z
  .string()
  .regex(ENVIRONMENT_PATTERN, `Use ${ENVIRONMENT_RULE}`);

/** A node reducer rule, matching node ids by glob or by regex. */
const RuleSchema = z
  .strictObject({
    id: NameSchema,
    service: z.string().min(1),
    glob: z.string().min(1).optional(),
    regex: z.string().min(1).optional(),
  })
  .check((ctx) => {
    const { glob, regex } = ctx.value;
    if ((glob == null) === (regex == null)) {
      ctx.issues.push({
        code: "custom",
        message: 'Give a rule either "glob" or "regex"',
        input: ctx.value,
      });
    }
    if (regex == null) return;
    try {
      RegExp(regex);
    } catch (err) {
      ctx.issues.push({
        code: "custom",
        message: `Invalid regex: ${(err as Error).message}`,
        input: regex,
        path: ["regex"],
      });
    }
  })
  .transform(({ id, service, glob, regex }) =>
    glob != null
      ? { id, service, glob }
      : { id, service, regex: RegExp(regex!) },
  );

const TranslationSchema = z.strictObject({
  type: z.literal("reduce"),
  rule: RuleSchema,
});

/**
 * A views.json in an environment's folder: the views of the environment's
 * latest snapshot that `infrascan mcp` serves.
 */
const ViewsFileSchema = z
  .strictObject({
    views: z.array(
      z.strictObject({
        name: NameSchema,
        translations: z.array(TranslationSchema),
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
