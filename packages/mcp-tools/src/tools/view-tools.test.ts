import t from "tap";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type {
  InformationalGraph,
  Node,
} from "@infrascan/informational-serializer";
import { createStateResolver } from "../store";
import { withViews, type View, type ViewStore } from "../views";
import { callTool, callToolResult, makeStore } from "./test-helpers";
import { registerPreviewView } from "./view-tools";

function node(id: string, category: string, parent?: string): Node {
  return {
    $graph: { id, label: id, nodeType: category, nodeClass: "visual", parent },
    resource: { id, name: id, category },
    tenant: { provider: "aws", tenantId: "123456789012" },
  } as Node;
}

/** An account holding the given functions. */
const graph = (...functions: string[]): InformationalGraph => ({
  nodes: [
    node("account", "account"),
    ...functions.map((id) => node(id, "lambda", "account")),
  ],
  edges: [],
});

const reduce = (id: string, glob: string) => ({
  type: "reduce" as const,
  rule: { id, service: "lambda", glob },
});

const quiet: View = {
  name: "quiet",
  description: "prod with its PR previews collapsed",
  version: 1,
  translations: [reduce("previews", "pr-*")],
};

/** A server with preview_view over prod's two snapshots and staging's one. */
function server(views: ViewStore = { read: async () => [quiet] }) {
  const store = withViews(
    makeStore([
      { ref: { id: "prod-20261201000000" }, graph: graph("pr-1") },
      {
        ref: { id: "prod-20261205000000" },
        graph: graph("pr-1", "pr-2", "api"),
      },
      { ref: { id: "staging-20261205000000" }, graph: graph("api") },
    ]),
    views,
  );
  const mcp = new McpServer({ name: "test", version: "1.0.0" });
  registerPreviewView(mcp, store, createStateResolver(store), views);
  return mcp;
}

t.test("preview_view tries translations on the latest snapshot", async (t) => {
  t.same(
    await callTool(server(), "preview_view", {
      environment: "prod",
      translations: [reduce("previews", "pr-*"), reduce("nothing", "none-*")],
    }),
    {
      snapshot: "prod-20261205000000",
      translations: [reduce("previews", "pr-*"), reduce("nothing", "none-*")],
      nodes: { before: 4, after: 3 },
      edges: { before: 0, after: 0 },
      rules: [
        { rule: "previews", collapsed: 2, into: ["account-previews"] },
        { rule: "nothing", collapsed: 0, into: [] },
      ],
      warnings: [
        "Rule nothing collapsed nothing: no two nodes it matches share a parent. Check what it matches with search_infrastructure, filtering by category lambda and by id with match glob or regex.",
      ],
    },
  );
});

t.test(
  "preview_view shows a saved view, or tries a change to it",
  async (t) => {
    const saved = (await callTool(server(), "preview_view", {
      environment: "prod",
      view: "quiet",
    })) as Record<string, unknown>;
    t.same(saved.view, {
      name: "quiet",
      description: "prod with its PR previews collapsed",
      version: 1,
    });
    t.same(saved.translations, quiet.translations);

    const changed = (await callTool(server(), "preview_view", {
      environment: "prod",
      view: "quiet",
      translations: [reduce("everything", "*")],
    })) as Record<string, unknown>;
    t.same(changed.translations, [reduce("everything", "*")]);
    t.same(changed.nodes, { before: 4, after: 2 });
  },
);

t.test("preview_view tells the model what to fix", async (t) => {
  const errorOf = async (args: Record<string, unknown>, views?: ViewStore) => {
    const result = await callToolResult(server(views), "preview_view", args);
    t.equal(result.isError, true);
    return result.content[0].type === "text" ? result.content[0].text : "";
  };

  t.match(
    await errorOf({ translations: [reduce("a", "*")] }),
    /There are 2 environments, so pass one as environment: prod, staging/,
  );
  t.match(
    await errorOf({ environment: "dev", translations: [reduce("a", "*")] }),
    /No environment named dev. The environments are: prod, staging/,
  );
  t.match(
    await errorOf({ environment: "prod", view: "loud" }),
    /prod has no view named loud. Its views are: quiet/,
  );
  t.match(
    await errorOf(
      { environment: "prod", view: "loud" },
      { read: async () => [] },
    ),
    /Its views are: none yet/,
  );
  t.match(
    await errorOf({ environment: "prod" }),
    /Give translations to try, a saved view, or both/,
  );
  t.match(
    await errorOf({
      environment: "prod",
      translations: [{ type: "reduce", rule: { id: "a", service: "lambda" } }],
    }),
    /either "glob" or "regex"/,
    "an invalid translation is refused with the schema's message",
  );
});
