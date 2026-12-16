/* eslint-disable import/no-extraneous-dependencies -- both are bundled into the page, so nothing depends on them at run time */
import { App } from "@modelcontextprotocol/ext-apps";
import {
  createViewer,
  type GraphData,
  type GraphNode,
  type GraphStyle,
  type NodeDetails,
  type SpritesheetData,
  type ViewerAction,
} from "@infrascan/graph-renderer";
/* eslint-enable import/no-extraneous-dependencies */
import {
  collapseCategory,
  collapsePrefix,
  contextFor,
  describe,
  dropAt,
  expandRule,
  familyPrefix,
  hidesIsolated,
  isUnsaved,
  MOST_TRANSLATIONS,
  removeNode,
  slug,
  toggleHideIsolated,
  type Shown,
  type Translation,
} from "./edits.js";

declare global {
  interface Window {
    /** Put in the page by scripts/build-html.mjs. */
    INFRASCAN_PRESET?: {
      style: GraphStyle;
      icons: SpritesheetData;
      image: string;
    };
  }
}

/** What load_view_graph responds with. */
interface Loaded {
  environment: string;
  snapshot: string;
  view?: { name: string; description: string; version: number };
  translations: Translation[];
  nodes: { before: number; after: number };
  edges: { before: number; after: number };
  warnings?: string[];
  graph: GraphData;
}

/** What show_view was called with. */
interface Asked {
  environment?: string;
  view?: string;
  translations?: Translation[];
}

const CSS = `
html, body { margin: 0; height: 100%; }
body { background: transparent; }
#app { display: flex; flex-direction: column; height: 640px; overflow: hidden; background: #0e1117; color: #e6ebf5;
  font: 13px/1.45 Inter, system-ui, -apple-system, "Segoe UI", Helvetica, Arial, sans-serif;
  --bar: #151a24; --line: rgba(255, 255, 255, 0.1); --muted: #8f9bb0; --hover: rgba(255, 255, 255, 0.07);
  --accent: #5b9dff; --warn: #f0b429; --bad: #ff6b6b; --field: rgba(255, 255, 255, 0.06); }
#app[data-theme="light"] { background: #f6f8fb; color: #0f172a; --bar: #ffffff; --line: rgba(15, 23, 42, 0.12);
  --muted: #64748b; --hover: rgba(15, 23, 42, 0.06); --accent: #2563eb; --warn: #b45309; --bad: #dc2626;
  --field: rgba(15, 23, 42, 0.04); }
#app.fill { height: 100vh; }
#app * { box-sizing: border-box; }
.va-graph { flex: 1; min-height: 0; position: relative; }
.va-empty { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  color: var(--muted); padding: 24px; text-align: center; pointer-events: none; }
.va-bar { background: var(--bar); border-top: 1px solid var(--line); padding: 8px 10px; display: flex;
  flex-direction: column; gap: 6px; }
.va-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.va-title { font-weight: 600; margin-right: 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  max-width: 100%; }
.va-muted { color: var(--muted); }
.va-grow { flex: 1; min-width: 8px; }
.va-button { height: 28px; padding: 0 10px; border: 1px solid var(--line); border-radius: 7px; background: transparent;
  color: inherit; font: inherit; cursor: pointer; white-space: nowrap; }
.va-button:hover:not(:disabled) { background: var(--hover); }
.va-button:disabled { opacity: 0.45; cursor: default; }
.va-button[aria-pressed="true"] { border-color: var(--accent); color: var(--accent); }
.va-primary { background: var(--accent); border-color: var(--accent); color: #fff; }
.va-primary:hover:not(:disabled) { background: var(--accent); filter: brightness(1.1); }
.va-button:focus-visible, .va-input:focus-visible, .va-chip button:focus-visible { outline: 2px solid var(--accent);
  outline-offset: 1px; }
.va-chip { display: inline-flex; align-items: center; gap: 2px; height: 24px; padding: 0 2px 0 9px;
  border-radius: 12px; background: var(--field); border: 1px solid var(--line); white-space: nowrap; }
.va-chip button { width: 20px; height: 20px; border: 0; border-radius: 10px; background: transparent; color: var(--muted);
  cursor: pointer; font: inherit; line-height: 1; }
.va-chip button:hover { background: var(--hover); color: inherit; }
.va-input { height: 28px; padding: 0 9px; border: 1px solid var(--line); border-radius: 7px; background: var(--field);
  color: inherit; font: inherit; min-width: 0; }
.va-input::placeholder { color: var(--muted); }
.va-note { max-height: 66px; overflow: auto; }
.va-note.warn { color: var(--warn); }
.va-note.bad { color: var(--bad); }
[hidden] { display: none !important; }
`;

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const created = document.createElement(tag);
  if (className != null) {
    created.className = className;
  }
  if (text != null) {
    created.textContent = text;
  }
  return created;
}

function button(text: string, title: string, className = "va-button") {
  const created = element("button", className, text);
  created.type = "button";
  created.title = title;
  return created;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const style = element("style");
style.textContent = CSS;
document.head.appendChild(style);

const root = document.getElementById("app") as HTMLElement;
const graphHost = element("div", "va-graph");
const empty = element("div", "va-empty", "Waiting for a graph to show…");
const bar = element("div", "va-bar");
root.append(graphHost, bar);

const app = new App(
  { name: "infrascan-view-app", version: "1.0.0" },
  { availableDisplayModes: ["inline", "fullscreen"] },
);

// --------------------------------------------------------------------- state

let shown: Shown | undefined;
let loaded: Loaded | undefined;
/** The translations before each change, for Undo. */
let history: Translation[][] = [];
let busy = false;
let selected: GraphNode | null = null;
let fullscreen = false;
/** What the saved view being shown says it shows, to offer when it is replaced. */
let about = "";

// ------------------------------------------------------------------ the bar

const title = element("span", "va-title");
const counts = element("span", "va-muted");
const hideIsolated = button(
  "Hide unconnected",
  "Hide the resources connected to nothing",
);
const undo = button("Undo", "Undo the last change");
const reset = button("Reset", "Drop every change and show the whole snapshot");
const save = button("Save…", "Save what you see as a view", "va-button");
const expand = button("Full screen", "Show the graph full screen");
expand.hidden = true;
const controls = element("div", "va-row");
controls.append(
  title,
  counts,
  element("span", "va-grow"),
  hideIsolated,
  undo,
  reset,
  save,
  expand,
);

const chips = element("div", "va-row");
const note = element("div", "va-note");
note.hidden = true;

// Not forms: hosts sandbox the page without allow-forms, which blocks submitting one.
const saveRow = element("div", "va-row");
saveRow.hidden = true;
const saveName = element("input", "va-input");
saveName.placeholder = "view-name";
saveName.setAttribute("aria-label", "View name");
saveName.maxLength = 64;
const saveAbout = element("input", "va-input va-grow");
saveAbout.placeholder = "What the view shows, e.g. prod without preview stacks";
saveAbout.setAttribute("aria-label", "What the view shows");
saveAbout.maxLength = 500;
const saveNew = button(
  "Save as new view",
  "Save as a new view, leaving every saved view as it is",
  "va-button va-primary",
);
const saveOver = button("Replace", "Replace the saved view with what you see");
const saveCancel = button("Cancel", "Close without saving");
saveRow.append(saveName, saveAbout, saveNew, saveOver, saveCancel);

const askRow = element("div", "va-row");
askRow.hidden = true;
const ask = element("input", "va-input va-grow");
ask.placeholder =
  "Ask for a change, e.g. collapse the queues too, or drop the selected node";
ask.setAttribute("aria-label", "Ask the assistant for a change to this view");
const askSend = button(
  "Ask",
  "Send to the assistant, with what you are looking at",
);
askRow.append(ask, askSend);

bar.append(controls, chips, note, saveRow, askRow);

function showNote(text: string | undefined, kind: "" | "warn" | "bad" = "") {
  note.hidden = text == null || text === "";
  note.textContent = text ?? "";
  note.className = `va-note ${kind}`.trim();
}

// ------------------------------------------------------------------- viewer

const preset = window.INFRASCAN_PRESET;

/** Applies a change to the translations, set below once the loader exists. */
let change: (next: Translation[]) => Promise<void> = async () => undefined;

function actionsFor(details: NodeDetails): ViewerAction[] {
  const { node } = details;
  if (shown == null) {
    return [];
  }
  const { translations } = shown;
  const data = (node.data ?? {}) as {
    category?: string;
    rule?: string;
    count?: number;
  };
  const actions: ViewerAction[] = [
    {
      label: "Remove",
      title:
        details.children.length > 0
          ? "Remove this from the view, with everything inside it"
          : "Remove this node from the view, with its connections",
      run: () => change(removeNode(translations, node.id)),
    },
  ];
  if (data.rule != null) {
    const { rule } = data;
    actions.push({
      label: "Expand",
      title: `Show the ${data.count ?? ""} nodes collapsed into this one again`,
      run: () => change(expandRule(translations, rule)),
    });
  } else if (details.children.length === 0 && data.category != null) {
    const { category } = data;
    const prefix = familyPrefix(node.label);
    if (prefix != null) {
      actions.push({
        label: `Collapse ${prefix}*`,
        title: `Collapse the ${category} nodes named ${prefix}… into one node under each parent`,
        run: () => change(collapsePrefix(translations, category, prefix)),
      });
    }
    actions.push({
      label: `Collapse all ${category}`,
      title: `Collapse every ${category} node into one node under each parent`,
      run: () => change(collapseCategory(translations, category)),
    });
  }
  return actions;
}

const viewer = createViewer(graphHost, {
  style: preset?.style,
  spritesheets:
    preset == null ? [] : [{ image: preset.image, data: preset.icons }],
  theme: "auto",
  actions: actionsFor,
});
graphHost.append(empty);

function setTheme(theme: "dark" | "light") {
  root.dataset.theme = theme;
  if (viewer.getTheme() !== theme) {
    viewer.setTheme(theme);
  }
}
setTheme(viewer.getTheme());
// The viewer's own Theme button changes the graph: keep the bar in step with it.
new MutationObserver(() => {
  root.dataset.theme = viewer.getTheme();
}).observe(viewer.root, { attributes: true, attributeFilter: ["data-theme"] });

// ------------------------------------------------------------ host and server

/** Tells the model what the user is looking at. Hosts that cannot take it are left alone. */
let contextTimer: ReturnType<typeof setTimeout> | undefined;
async function sendContext() {
  clearTimeout(contextTimer);
  contextTimer = undefined;
  if (shown == null || app.getHostCapabilities()?.updateModelContext == null) {
    return;
  }
  const data = (selected?.data ?? {}) as { category?: string };
  try {
    await app.updateModelContext({
      content: [
        {
          type: "text",
          text: contextFor(
            shown,
            selected == null
              ? undefined
              : {
                  id: selected.id,
                  label: selected.label,
                  category: data.category,
                },
          ),
        },
      ],
    });
  } catch {
    // The view still works without the model knowing its state.
  }
}
function queueContext() {
  clearTimeout(contextTimer);
  contextTimer = setTimeout(sendContext, 400);
}

/** Calls one of the server's tools and reads its JSON response. A tool error is thrown with its message. */
async function call<T>(name: string, args: Record<string, unknown>) {
  const result = await app.callServerTool({ name, arguments: args });
  const text = result.content
    .map((block) => (block.type === "text" ? block.text : ""))
    .join("");
  if (result.isError) {
    throw new Error(text === "" ? `${name} failed` : text);
  }
  return JSON.parse(text) as T;
}

function draw() {
  const has = shown != null && loaded != null;
  empty.hidden = has;
  hideIsolated.disabled = !has || busy;
  undo.disabled = !has || busy || history.length === 0;
  reset.disabled = !has || busy || (shown?.translations.length ?? 0) === 0;
  save.disabled = !has || busy;
  chips.replaceChildren();
  if (shown == null || loaded == null) {
    title.textContent = "";
    counts.textContent = "";
    return;
  }
  const unsaved = isUnsaved(shown);
  let name = "whole snapshot";
  if (shown.view != null) {
    name = `${shown.view}${unsaved ? " (unsaved changes)" : ""}`;
  } else if (unsaved) {
    name = "unsaved view";
  }
  title.textContent = `${shown.environment} · ${name}`;
  title.title = `Snapshot ${loaded.snapshot}`;
  counts.textContent =
    loaded.nodes.after === loaded.nodes.before
      ? `${loaded.nodes.after.toLocaleString()} resources`
      : `${loaded.nodes.after.toLocaleString()} of ${loaded.nodes.before.toLocaleString()} resources`;
  hideIsolated.setAttribute(
    "aria-pressed",
    String(hidesIsolated(shown.translations)),
  );
  shown.translations.forEach((translation, index) => {
    const chip = element("span", "va-chip", describe(translation));
    chip.title = JSON.stringify(translation);
    const drop = element("button", undefined, "×");
    drop.type = "button";
    drop.title = "Undo this change";
    drop.setAttribute("aria-label", `Undo: ${describe(translation)}`);
    drop.disabled = busy;
    drop.addEventListener("click", () => {
      if (shown != null) {
        change(dropAt(shown.translations, index));
      }
    });
    chip.append(drop);
    chips.append(chip);
  });
  chips.hidden = shown.translations.length === 0;
}

/**
 * Loads and draws the graph for what was asked. When it fails, what is on screen stays as it was and the reason is
 * shown, so a change the server refuses costs the user nothing.
 */
async function load(asked: Asked, next?: Translation[]): Promise<boolean> {
  if (asked.environment == null) {
    showNote("show_view was called without an environment.", "bad");
    return false;
  }
  busy = true;
  draw();
  try {
    const result = await call<Loaded>("load_view_graph", {
      environment: asked.environment,
      ...(asked.view == null ? {} : { view: asked.view }),
      ...(asked.translations == null
        ? {}
        : { translations: asked.translations }),
    });
    const before = shown;
    loaded = result;
    if (next == null) {
      // A fresh call of show_view: start again from what it names.
      history = [];
      about = result.view?.description ?? "";
      shown = {
        environment: result.environment,
        view: result.view?.name,
        translations: result.translations,
        saved:
          result.view != null && asked.translations == null
            ? result.translations
            : undefined,
      };
    } else if (before != null) {
      shown = { ...before, translations: result.translations };
    }
    selected = null;
    viewer.setGraph(result.graph);
    showNote(result.warnings?.join("\n"), "warn");
    return true;
  } catch (error) {
    showNote(messageOf(error), "bad");
    return false;
  } finally {
    busy = false;
    draw();
    queueContext();
  }
}

change = async (next) => {
  if (shown == null || busy) {
    return;
  }
  if (next.length > MOST_TRANSLATIONS) {
    showNote(
      `A view takes at most ${MOST_TRANSLATIONS} changes. Undo one, or ask the assistant to combine some.`,
      "bad",
    );
    return;
  }
  const previous = shown.translations;
  if (next === previous) {
    return;
  }
  const done = await load(
    { environment: shown.environment, translations: next },
    next,
  );
  if (done) {
    history.push(previous);
    draw();
  }
};

// ------------------------------------------------------------------ actions

hideIsolated.addEventListener("click", () => {
  if (shown != null) {
    change(toggleHideIsolated(shown.translations));
  }
});

undo.addEventListener("click", async () => {
  const previous = history[history.length - 1];
  if (shown == null || previous == null || busy) {
    return;
  }
  const done = await load(
    { environment: shown.environment, translations: previous },
    previous,
  );
  if (done) {
    history.pop();
    draw();
  }
});

reset.addEventListener("click", () => change([]));

function closeSave() {
  saveRow.hidden = true;
}

save.addEventListener("click", () => {
  if (shown == null) {
    return;
  }
  saveRow.hidden = !saveRow.hidden;
  if (saveRow.hidden) {
    return;
  }
  saveName.value = "";
  saveAbout.value = about;
  saveOver.hidden = shown.view == null;
  saveOver.textContent = `Replace ${shown.view ?? ""}`;
  saveName.focus();
});
saveCancel.addEventListener("click", closeSave);

async function saveAs(mode: "fork_view" | "overwrite_view", name: string) {
  if (shown == null || busy) {
    return;
  }
  const description = saveAbout.value.trim();
  if (name === "" || description === "") {
    showNote("Give the view a name and say what it shows.", "bad");
    return;
  }
  if (shown.translations.length === 0) {
    showNote(
      "There is nothing to save yet: a view needs at least one change.",
      "bad",
    );
    return;
  }
  busy = true;
  draw();
  try {
    const saved = await call<{ version: number }>(mode, {
      environment: shown.environment,
      name,
      description,
      translations: shown.translations,
    });
    shown = { ...shown, view: name, saved: shown.translations };
    about = description;
    closeSave();
    showNote(`Saved as ${name}, version ${saved.version}.`);
  } catch (error) {
    showNote(messageOf(error), "bad");
  } finally {
    busy = false;
    draw();
    queueContext();
  }
}

/** Runs `action` when Enter is pressed in any of the inputs. */
function onEnter(inputs: HTMLInputElement[], action: () => void) {
  inputs.forEach((input) =>
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.isComposing) {
        event.preventDefault();
        action();
      }
    }),
  );
}

const saveFork = () => {
  const name = saveName.value.trim();
  saveAs("fork_view", name === "" ? "" : slug(name));
};
saveNew.addEventListener("click", saveFork);
onEnter([saveName, saveAbout], saveFork);
saveOver.addEventListener("click", () => {
  if (shown?.view != null) {
    saveAs("overwrite_view", shown.view);
  }
});

const sendAsk = async () => {
  const text = ask.value.trim();
  if (text === "") {
    return;
  }
  askSend.disabled = true;
  try {
    // The model needs what is on screen before it reads the request.
    await sendContext();
    const result = await app.sendMessage({
      role: "user",
      content: [{ type: "text", text }],
    });
    if (result.isError) {
      throw new Error("The assistant did not take the message.");
    }
    ask.value = "";
  } catch (error) {
    showNote(messageOf(error), "bad");
  } finally {
    askSend.disabled = false;
  }
};
askSend.addEventListener("click", sendAsk);
onEnter([ask], sendAsk);

expand.addEventListener("click", async () => {
  try {
    const result = await app.requestDisplayMode({
      mode: fullscreen ? "inline" : "fullscreen",
    });
    fullscreen = result.mode === "fullscreen";
    root.classList.toggle("fill", fullscreen);
    expand.textContent = fullscreen ? "Exit full screen" : "Full screen";
  } catch (error) {
    showNote(messageOf(error), "bad");
  }
});

viewer.renderer.on("select", (node) => {
  selected = node;
  queueContext();
});

// ------------------------------------------------------------------ connect

function applyHostContext() {
  const context = app.getHostContext();
  if (context == null) {
    return;
  }
  if (context.theme === "dark" || context.theme === "light") {
    setTheme(context.theme);
  }
  fullscreen = context.displayMode === "fullscreen";
  const fixed =
    context.containerDimensions != null &&
    "height" in context.containerDimensions;
  root.classList.toggle("fill", fullscreen || fixed);
  expand.textContent = fullscreen ? "Exit full screen" : "Full screen";
  expand.hidden = !(
    context.availableDisplayModes?.includes("fullscreen") ?? false
  );
}

app.ontoolinput = (params) => {
  load((params.arguments ?? {}) as Asked);
};
app.onhostcontextchanged = applyHostContext;
app.onteardown = async () => {
  viewer.destroy();
  return {};
};

draw();
app
  .connect()
  .then(() => {
    applyHostContext();
    askRow.hidden = app.getHostCapabilities()?.message == null;
  })
  .catch((error) => {
    showNote(
      `Could not connect to the conversation: ${messageOf(error)}`,
      "bad",
    );
  });
