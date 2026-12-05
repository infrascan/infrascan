/**
 * test-helpers.ts
 *
 * Shared utilities for tool unit tests.  Provides a minimal InformationalGraph
 * node factory and a round-trip tool caller that wires an McpServer to an
 * MCP SDK Client via InMemoryTransport.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import {
  CallToolResultSchema,
  type CallToolResult,
} from "@modelcontextprotocol/sdk/types.js";
import type {
  Node,
  InformationalGraph,
} from "@infrascan/informational-serializer";
import { buildScanState, type ScanState } from "./state";
import { StaticStateProvider } from "../providers/static";

// ---------------------------------------------------------------------------
// Minimal node factory
// ---------------------------------------------------------------------------

/**
 * makeNode
 *
 * Creates a minimal InformationalGraph Node for use in tests.
 * All fields default to sensible values; override via the optional
 * `overrides` partial to set only what the test cares about.
 */
export function makeNode(
  id: string,
  name: string,
  overrides: Partial<Node> = {},
): Node {
  return {
    $graph: {
      id,
      label: name,
      nodeType: "generic",
      nodeClass: "visual",
      parent: undefined,
    },
    resource: {
      id,
      name,
      category: "compute",
    },
    tenant: {
      provider: "aws",
      tenantId: "123456789012",
    },
    ...overrides,
  } as Node;
}

/**
 * makeGraph
 *
 * Wraps a set of nodes (and optional edges) into an InformationalGraph and
 * builds a ScanState from it.
 */
export function makeState(
  nodes: Node[],
  edges: InformationalGraph["edges"] = [],
): ScanState {
  return buildScanState({ nodes, edges });
}

/**
 * makeProvider
 *
 * Wraps a set of nodes (and optional edges) into an InformationalGraph and
 * serves it from a StaticStateProvider, for registering tools.
 */
export function makeProvider(
  nodes: Node[],
  edges: InformationalGraph["edges"] = [],
): StaticStateProvider {
  return new StaticStateProvider({ nodes, edges });
}

// ---------------------------------------------------------------------------
// In-process round-trip caller
// ---------------------------------------------------------------------------

/**
 * callToolResult
 *
 * Connects a fresh Client to the given server via InMemoryTransport, calls
 * the named tool, and returns the parsed result as the model would see it,
 * including tool errors (`isError`) such as rejected arguments.
 */
export async function callToolResult(
  server: McpServer,
  toolName: string,
  input: Record<string, unknown>,
): Promise<CallToolResult> {
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();

  const client = new Client(
    { name: "test-client", version: "1.0.0" },
    { capabilities: {} },
  );

  await server.connect(serverTransport);
  await client.connect(clientTransport);

  try {
    return CallToolResultSchema.parse(
      await client.callTool({
        name: toolName,
        arguments: input,
      }),
    );
  } finally {
    await client.close();
  }
}

/**
 * callTool
 *
 * Calls the named tool through callToolResult and returns the first text
 * content block parsed as JSON (or the raw text when it is not JSON).
 * Throws if the tool returns an error or no text content.
 */
export async function callTool(
  server: McpServer,
  toolName: string,
  input: Record<string, unknown>,
): Promise<unknown> {
  const response = await callToolResult(server, toolName, input);

  if (response.isError) {
    console.log(response);
    throw new Error(`Tool "${toolName}" returned an error`);
  }

  const textBlock = response.content.find((b) => b.type === "text");

  if (!textBlock) {
    throw new Error(`Tool "${toolName}" returned no text content`);
  }

  try {
    return JSON.parse(textBlock.text) as unknown;
  } catch {
    return textBlock.text;
  }
}
