import { readFileSync, writeFileSync } from "fs";
import { resolve } from "path";
import { env } from "process";
import { DEFAULT_PROFILE } from "@smithy/shared-ini-file-loader";
import type { ParsedIniData } from "@smithy/types";
import { z } from "zod";

/**
 * One account within an environment, and the regions to scan in it.
 *
 * Credentials are resolved from `profile`, then `roleToAssume`, then `credentialSource`. With none of these set,
 * the default credential provider chain is used.
 */
export const AccountConfigSchema = z.strictObject(
  {
    profile: z.string({ error: "Expected a profile name" }).optional(),
    roleToAssume: z.string({ error: "Expected a role ARN" }).optional(),
    credentialSource: z
      .enum(["env", "default"], { error: 'Expected "env" or "default"' })
      .optional(),
    regions: z
      .array(z.string({ error: "Expected a region name" }), {
        error: "Expected a list of region names",
      })
      .optional(),
    defaultRegion: z.string({ error: "Expected a region name" }).optional(),
  },
  {
    // The error option applies to every issue raised on the object itself, so only override the
    // "not an object" message, and name any unknown keys.
    error: (issue) => {
      if (issue.code === "unrecognized_keys") {
        const keys = issue.keys.map((key) => `"${key}"`).join(", ");
        return `Unknown key${issue.keys.length > 1 ? "s" : ""}: ${keys}`;
      }
      if (issue.code === "invalid_type") {
        return "Expected an object";
      }
      return undefined;
    },
  },
);

/**
 * An environment: a group of accounts, each with the regions to scan. This is the format of the scan config file.
 */
export const ScanConfigSchema = z.array(AccountConfigSchema, {
  error: "Expected the config to be a list of accounts",
});

export type AccountConfig = z.infer<typeof AccountConfigSchema>;

export type ScanConfig = z.infer<typeof ScanConfigSchema>;

function describeIssue(issue: z.core.$ZodIssue): string {
  const [index, field, ...rest] = issue.path;
  if (index === undefined) {
    return issue.message;
  }
  const account = `Account ${Number(index) + 1}`;
  if (field === undefined) {
    return `${account}: ${issue.message}`;
  }
  const fieldPath = [field, ...rest]
    .map((segment, position) => {
      if (typeof segment === "number") {
        return `[${segment}]`;
      }
      return position === 0 ? String(segment) : `.${String(segment)}`;
    })
    .join("");
  return `${account}, "${fieldPath}": ${issue.message}`;
}

/**
 * Checks a parsed config file against {@link ScanConfigSchema}, throwing an error which lists every problem found.
 */
export function validateConfig(config: unknown): ScanConfig {
  const result = ScanConfigSchema.safeParse(config);
  if (!result.success) {
    const problems = result.error.issues.map(describeIssue);
    throw new Error(
      problems.length === 1
        ? problems[0]
        : `${problems.length} problems:\n${problems
            .map((problem) => `  - ${problem}`)
            .join("\n")}`,
    );
  }
  return result.data;
}

export function getConfig(path: string): ScanConfig {
  const resolvedConfigPath = resolve(path);
  return validateConfig(JSON.parse(readFileSync(resolvedConfigPath, "utf8")));
}

export function writeConfig(path: string, config: ScanConfig) {
  writeFileSync(resolve(path), `${JSON.stringify(config, null, 2)}\n`, "utf8");
}

export function getDefaultRegion(
  parsedAwsConfig?: ParsedIniData,
  currentProfile?: string,
): string | undefined {
  const profile = currentProfile ?? env.AWS_PROFILE ?? DEFAULT_PROFILE;
  return env.AWS_REGION ?? parsedAwsConfig?.[profile]?.region;
}
