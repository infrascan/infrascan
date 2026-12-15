/**
 * A minimal MCP Apps host for the browser test: it loads the page in a
 * sandboxed iframe under the CSP a host builds from the page's csp.json,
 * sends it a tool result, answers its tool calls, and records what it asks.
 */
import {
  AppBridge,
  PostMessageTransport,
} from "@modelcontextprotocol/ext-apps/app-bridge";
import type {
  McpUiHostCapabilities,
  McpUiHostContext,
} from "@modelcontextprotocol/ext-apps";

type CallToolResult = Parameters<AppBridge["sendToolResult"]>[0];

export interface MountOptions {
  html: string;
  /** The Content-Security-Policy to load the page under. */
  policy: string;
  toolResult: CallToolResult;
  /** What the host answers every tool call with. */
  toolCallResult?: CallToolResult;
  hostContext?: McpUiHostContext;
  capabilities?: McpUiHostCapabilities;
}

export interface HostRecord {
  initialized: boolean;
  toolCalls: unknown[];
  modelContexts: unknown[];
  displayModes: string[];
}

/** The page with its CSP set by a meta tag, first in its head. */
function withPolicy(html: string, policy: string): string {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${policy}">`;
  return html.replace(/<head>/i, `<head>${meta}`);
}

async function mountView(options: MountOptions): Promise<void> {
  const record: HostRecord = {
    initialized: false,
    toolCalls: [],
    modelContexts: [],
    displayModes: [],
  };
  Object.assign(window, { hostRecord: record });

  const iframe = document.createElement("iframe");
  iframe.sandbox.add("allow-scripts");
  iframe.style.cssText = "width: 900px; height: 620px; border: 0;";
  document.body.append(iframe);
  const view = iframe.contentWindow as Window;

  const bridge = new AppBridge(
    null,
    { name: "test-host", version: "1.0.0" },
    options.capabilities ?? {},
    { hostContext: options.hostContext ?? {} },
  );
  bridge.oncalltool = async (params) => {
    record.toolCalls.push(params);
    return (
      options.toolCallResult ?? {
        content: [{ type: "text", text: "No such tool." }],
        isError: true,
      }
    );
  };
  bridge.onupdatemodelcontext = async (params) => {
    record.modelContexts.push(params);
    return {};
  };
  bridge.onrequestdisplaymode = async ({ mode }) => {
    record.displayModes.push(mode);
    await bridge.sendHostContextChange({ displayMode: mode });
    return { mode };
  };
  bridge.oninitialized = () => {
    record.initialized = true;
    void bridge.sendToolResult(options.toolResult);
  };
  await bridge.connect(new PostMessageTransport(view, view));
  iframe.srcdoc = withPolicy(options.html, options.policy);
}

Object.assign(window, { mountView });
