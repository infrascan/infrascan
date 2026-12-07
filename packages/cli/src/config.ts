import { readFileSync } from "fs";
import { resolve } from "path";
import { env } from "process";
import { DEFAULT_PROFILE } from "@smithy/shared-ini-file-loader";
import type { ParsedIniData } from "@smithy/types";
import { z } from "zod";

/**
 * One account, and the regions to scan in it.
 *
 * Credentials come from `profile`, then `roleToAssume`, then `"credentialSource": "env"` (environment variables).
 * With none of these set, the default credential provider chain is used.
 */
export const AccountConfigSchema = z.strictObject(
  {
    profile: z.string({ error: "Expected a profile name" }).optional(),
    roleToAssume: z.string({ error: "Expected a role ARN" }).optional(),
    credentialSource: z.enum(["env"], { error: 'Expected "env"' }).optional(),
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
 * A group of accounts, each with the regions to scan.
 */
export const ScanConfigSchema = z.array(AccountConfigSchema, {
  error: "Expected a list of accounts",
});

export type AccountConfig = z.infer<typeof AccountConfigSchema>;

export type ScanConfig = z.infer<typeof ScanConfigSchema>;

/**
 * An environment.json in a store: the environment's name, which must equal its folder name, and its accounts.
 */
export const EnvironmentFileSchema = z.strictObject(
  {
    name: z.string({ error: "Expected the environment name" }),
    accounts: ScanConfigSchema,
  },
  {
    error: (issue) => {
      if (issue.code === "unrecognized_keys") {
        const keys = issue.keys.map((key) => `"${key}"`).join(", ");
        return `Unknown key${issue.keys.length > 1 ? "s" : ""}: ${keys}`;
      }
      if (issue.code === "invalid_type") {
        return 'Expected an object with "name" and "accounts"';
      }
      return undefined;
    },
  },
);

export type EnvironmentFile = z.infer<typeof EnvironmentFileSchema>;

/**
 * A config file given with --config: a bare list of accounts, or an object holding them in "accounts" (an
 * environment.json, whose name is ignored).
 */
const ConfigObjectSchema = EnvironmentFileSchema.partial({ name: true });

function describeIssue(issue: z.core.$ZodIssue): string {
  const path = issue.path[0] === "accounts" ? issue.path.slice(1) : issue.path;
  const [index, field, ...rest] = path;
  if (index === undefined) {
    return issue.message;
  }
  if (typeof index !== "number") {
    return `"${String(index)}": ${issue.message}`;
  }
  const account = `Account ${index + 1}`;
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

function parseOrThrow<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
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

/**
 * Checks a parsed config file, a list of accounts or an object holding them in "accounts", throwing an error which
 * lists every problem found.
 */
export function validateConfig(config: unknown): ScanConfig {
  if (config == null || typeof config !== "object") {
    throw new Error(
      'Expected the config to be a list of accounts, or an object with "accounts"',
    );
  }
  return Array.isArray(config)
    ? parseOrThrow(ScanConfigSchema, config)
    : parseOrThrow(ConfigObjectSchema, config).accounts;
}

/**
 * Checks a parsed environment.json against {@link EnvironmentFileSchema}, throwing an error which lists every problem
 * found.
 */
export function validateEnvironmentFile(file: unknown): EnvironmentFile {
  return parseOrThrow(EnvironmentFileSchema, file);
}

export function getConfig(path: string): ScanConfig {
  const resolvedConfigPath = resolve(path);
  return validateConfig(JSON.parse(readFileSync(resolvedConfigPath, "utf8")));
}

export function getDefaultRegion(
  parsedAwsConfig?: ParsedIniData,
  currentProfile?: string,
): string | undefined {
  const profile = currentProfile ?? env.AWS_PROFILE ?? DEFAULT_PROFILE;
  return env.AWS_REGION ?? parsedAwsConfig?.[profile]?.region;
}
