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
  type ClientCapabilities,
} from "@modelcontextprotocol/sdk/types.js";
import type {
  Node,
  InformationalGraph,
} from "@infrascan/informational-serializer";
import type { GraphRef, GraphStore } from "../store";
import { buildScanState, type ResolveState, type ScanState } from "./state";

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
 * makeState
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
 * resolveTo
 *
 * A ResolveState which resolves every call to `state`, whatever graph it
 * names: for testing one tool's behaviour on one graph.
 */
/** A graph argument for tools whose ResolveState comes from resolveTo. */
export const TEST_GRAPH = { type: "snapshot", id: "test" } as const;

export function resolveTo(state: ScanState): ResolveState {
  return async () => state;
}

/**
 * makeStore
 *
 * An in-memory GraphStore holding the given snapshots, each a manifest
 * (defaults filled in from its id) and a graph. `get` counts its calls per
 * id in `gets`, so tests can check caching.
 */
export function makeStore(
  snapshots: {
    ref: Partial<GraphRef> & { id: string };
    graph: InformationalGraph;
  }[],
): GraphStore & { gets: Map<string, number> } {
  const refs = snapshots.map(({ ref }) => ({
    environment: ref.id.replace(/-\d{14}$/, ""),
    startedAt: "2026-12-05T14:30:12.000Z",
    completedAt: "2026-12-05T14:41:57.000Z",
    scans: [],
    ...ref,
  }));
  const graphs = new Map(snapshots.map(({ ref, graph }) => [ref.id, graph]));
  const gets = new Map<string, number>();
  return {
    gets,
    list: async () => refs.map((ref) => ({ ...ref })),
    get: async (id) => {
      gets.set(id, (gets.get(id) ?? 0) + 1);
      return graphs.get(id);
    },
  };
}

// ---------------------------------------------------------------------------
// In-process round-trip caller
// ---------------------------------------------------------------------------

/**
 * callToolResult
 *
 * Connects a fresh Client to the given server via InMemoryTransport, calls
 * the named tool, and returns the parsed result as the model would see it,
 * including tool errors (`isError`) such as rejected arguments. The client
 * advertises `capabilities` at initialize.
 */
export async function callToolResult(
  server: McpServer,
  toolName: string,
  input: Record<string, unknown>,
  capabilities: ClientCapabilities = {},
): Promise<CallToolResult> {
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();

  const client = new Client(
    { name: "test-client", version: "1.0.0" },
    { capabilities },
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
  capabilities: ClientCapabilities = {},
): Promise<unknown> {
  const response = await callToolResult(server, toolName, input, capabilities);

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
