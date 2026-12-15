/**
 * The changes the app makes to a view's translations when the user clicks, and how it puts them into words. Nothing
 * here touches the page, so that all of it can be tested.
 */

/** A translation as the server's view tools take it. */
export type Translation =
  | {
      type: "reduce";
      rule: { id: string; service: string; glob?: string; regex?: string };
    }
  | { type: "hide-isolated" }
  | { type: "remove"; nodes: string[] };

/** The most translations the view tools take in one call. */
export const MOST_TRANSLATIONS = 20;

/** The most ids one remove translation can list. */
export const MOST_REMOVED = 100;

/** What the app is showing. */
export interface Shown {
  environment: string;
  /** The saved view the translations started from, if any. */
  view?: string;
  translations: Translation[];
  /** The saved view's translations, to tell whether they have been changed. */
  saved?: Translation[];
}

/** A name the view tools accept in a rule id or view name: lowercase letters, digits and hyphens. */
export function slug(text: string): string {
  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/, "");
  return cleaned === "" ? "rule" : cleaned;
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}

/**
 * Adds a translation, keeping a hide-isolated last: what is connected to nothing depends on everything before it,
 * and the user who asked for unconnected resources to be hidden means the ones left at the end.
 */
function add(translations: Translation[], added: Translation): Translation[] {
  const last = translations[translations.length - 1];
  if (last?.type === "hide-isolated") {
    return [...translations.slice(0, -1), added, last];
  }
  return [...translations, added];
}

/** A rule id no rule has yet. */
function freshRuleId(translations: Translation[], wanted: string): string {
  const taken = new Set(
    translations.flatMap((translation) =>
      translation.type === "reduce" ? [translation.rule.id] : [],
    ),
  );
  if (!taken.has(wanted)) {
    return wanted;
  }
  let suffix = 2;
  while (taken.has(`${wanted}-${suffix}`)) {
    suffix += 1;
  }
  return `${wanted}-${suffix}`;
}

/** Removes one node from the view, adding it to the last remove when that still has room. */
export function removeNode(
  translations: Translation[],
  id: string,
): Translation[] {
  const hides = translations[translations.length - 1]?.type === "hide-isolated";
  const at = translations.length - (hides ? 2 : 1);
  const last = translations[at];
  if (last?.type === "remove" && last.nodes.length < MOST_REMOVED) {
    if (last.nodes.includes(id)) {
      return translations;
    }
    const merged: Translation = { type: "remove", nodes: [...last.nodes, id] };
    return translations.map((translation, index) =>
      index === at ? merged : translation,
    );
  }
  return add(translations, { type: "remove", nodes: [id] });
}

/** Collapses every node of a category into one node under each parent. */
export function collapseCategory(
  translations: Translation[],
  category: string,
): Translation[] {
  return add(translations, {
    type: "reduce",
    rule: {
      id: freshRuleId(translations, `all-${slug(category)}`),
      service: category,
      regex: ".",
    },
  });
}

/**
 * The start of a name that names a family of resources. A number after a break is what most often tells members of
 * a family apart, so `pr-142-api` gives `pr-`; a name without one gives everything up to its last hyphen,
 * underscore, dot or slash, so `orders-worker` gives `orders-`. Nothing when the name has no break, or the start is
 * too short to mean much.
 */
export function familyPrefix(name: string | undefined): string | undefined {
  if (name == null) {
    return undefined;
  }
  const match =
    /^(.*?[-_./])\d/.exec(name) ?? /^(.*[-_./])[^-_./]+$/.exec(name);
  return match != null && match[1].length >= 3 ? match[1] : undefined;
}

/** Collapses the nodes of a category whose ids hold a name starting with `prefix`. */
export function collapsePrefix(
  translations: Translation[],
  category: string,
  prefix: string,
): Translation[] {
  return add(translations, {
    type: "reduce",
    rule: {
      id: freshRuleId(translations, slug(prefix)),
      service: category,
      // Ids are mostly ARNs, which end with the resource's name after a colon or slash.
      regex: `(^|[:/])${escapeRegex(prefix)}`,
    },
  });
}

/** Undoes the reduce rule with this id, which expands the nodes it collapsed. */
export function expandRule(
  translations: Translation[],
  rule: string,
): Translation[] {
  return translations.filter(
    (translation) =>
      !(translation.type === "reduce" && translation.rule.id === rule),
  );
}

export function hidesIsolated(translations: Translation[]): boolean {
  return translations.some(
    (translation) => translation.type === "hide-isolated",
  );
}

/** Hides the resources connected to nothing, or shows them again. */
export function toggleHideIsolated(translations: Translation[]): Translation[] {
  if (hidesIsolated(translations)) {
    return translations.filter(
      (translation) => translation.type !== "hide-isolated",
    );
  }
  return [...translations, { type: "hide-isolated" }];
}

/** Drops the translation at `index`. */
export function dropAt(
  translations: Translation[],
  index: number,
): Translation[] {
  return translations.filter((_, at) => at !== index);
}

/** A translation in a few words, for the list the user sees. */
export function describe(translation: Translation): string {
  if (translation.type === "hide-isolated") {
    return "Hide unconnected";
  }
  if (translation.type === "remove") {
    return translation.nodes.length === 1
      ? "Remove 1 node"
      : `Remove ${translation.nodes.length} nodes`;
  }
  const { rule } = translation;
  if (rule.regex === ".") {
    return `Collapse all ${rule.service}`;
  }
  return `Collapse ${rule.service}: ${rule.id}`;
}

export function sameTranslations(a: Translation[], b: Translation[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Whether what is shown differs from the saved view it started from, or has never been saved. */
export function isUnsaved(shown: Shown): boolean {
  if (shown.view == null || shown.saved == null) {
    return shown.translations.length > 0;
  }
  return !sameTranslations(shown.translations, shown.saved);
}

/**
 * What the model is told about what the user is looking at, each time it changes, so that a request in words, such
 * as "collapse those too", can be applied to the right translations and node.
 */
export function contextFor(
  shown: Shown,
  selected?: { id: string; label?: string; category?: string },
): string {
  let state = "the whole latest snapshot, with no translations";
  if (shown.view != null) {
    state = isUnsaved(shown)
      ? `the saved view ${shown.view} with changes the user has not saved`
      : `the saved view ${shown.view}`;
  } else if (shown.translations.length > 0) {
    state = "a view the user has not saved";
  }
  const lines = [
    `In the Infrascan view app the user is looking at environment ${shown.environment}: ${state}.`,
    `Its translations, in order: ${JSON.stringify(shown.translations)}`,
  ];
  if (selected != null) {
    const about = [selected.label, selected.category]
      .filter((part) => part != null && part !== "")
      .join(", ");
    lines.push(
      `The node they have selected: ${selected.id}${
        about === "" ? "" : ` (${about})`
      }. "This", "that node" or "it" most likely means this node.`,
    );
  }
  lines.push(
    `To change what they see, call show_view with environment ${
      shown.environment
    } and the full list of translations with the change${
      shown.view == null ? "" : `, and view ${shown.view}`
    }. Save only when they ask.`,
  );
  return lines.join("\n");
}
