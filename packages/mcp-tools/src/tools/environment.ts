import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as z from "zod";
import type { StateProvider } from "../providers/types";
import { READ_ONLY_ANNOTATIONS } from "./annotations";

/**
 * The environment selection every graph tool takes. Spread into a tool's
 * input schema, and pass the value to provider.getState.
 */
export const environmentInput = {
  environment: z
    .string()
    .min(1)
    .max(256)
    .optional()
    .describe(
      "The id of the environment to query, from list_environments. Omit it for the default environment.",
    ),
};

/** list_environments: the environments the other tools can select. */
export function registerListEnvironments(
  server: McpServer,
  provider: StateProvider,
) {
  server.registerTool(
    "list_environments",
    {
      title: "List infrastructure environments",
      description:
        "Lists the environments of the user's scanned cloud infrastructure, each its own graph (e.g. production and staging). Pass an environment's id as the environment argument of the other tools to query it; they use the default environment when it is omitted. Ids returned by the other tools belong to the environment they were queried in. Responds with { environments }, each { id, name?, description?, isDefault? }.",
      inputSchema: {},
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async () => {
      const environments = await provider.listEnvironments();
      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify({ environments }),
          },
        ],
      };
    },
  );
}
