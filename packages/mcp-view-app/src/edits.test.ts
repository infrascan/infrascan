import t from "tap";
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
  removeNode,
  slug,
  toggleHideIsolated,
  type Translation,
} from "./edits.js";

const hide: Translation = { type: "hide-isolated" };

t.test("removeNode gathers removed nodes into one translation", (t) => {
  let translations = removeNode([], "a");
  translations = removeNode(translations, "b");
  t.same(translations, [{ type: "remove", nodes: ["a", "b"] }]);
  t.equal(removeNode(translations, "a"), translations, "an id is listed once");

  const full: Translation = {
    type: "remove",
    nodes: Array.from({ length: 100 }, (_, index) => `n${index}`),
  };
  t.same(removeNode([full], "extra"), [
    full,
    { type: "remove", nodes: ["extra"] },
  ]);
  t.end();
});

t.test("a change goes before hide-isolated, which stays last", (t) => {
  t.same(removeNode([hide], "a"), [{ type: "remove", nodes: ["a"] }, hide]);
  t.same(removeNode([{ type: "remove", nodes: ["a"] }, hide], "b"), [
    { type: "remove", nodes: ["a", "b"] },
    hide,
  ]);
  const collapsed = collapseCategory([hide], "lambda");
  t.equal(collapsed[collapsed.length - 1], hide);
  t.end();
});

t.test("collapsing writes rules the view tools accept", (t) => {
  const once = collapseCategory([], "Lambda Functions");
  t.same(once, [
    {
      type: "reduce",
      rule: {
        id: "all-lambda-functions",
        service: "Lambda Functions",
        regex: ".",
      },
    },
  ]);
  const twice = collapseCategory(once, "Lambda Functions");
  t.equal(
    (twice[1] as Extract<Translation, { type: "reduce" }>).rule.id,
    "all-lambda-functions-2",
    "rule ids are not repeated",
  );

  const [byPrefix] = collapsePrefix([], "lambda", "pr-");
  if (byPrefix.type !== "reduce" || byPrefix.rule.regex == null) {
    throw new Error("expected a reduce rule with a regex");
  }
  const regex = new RegExp(byPrefix.rule.regex);
  t.ok(regex.test("arn:aws:lambda:eu-west-1:1:function:pr-12-api"));
  t.ok(regex.test("pr-12-api"));
  t.notOk(regex.test("arn:aws:lambda:eu-west-1:1:function:expr-12"));
  t.match(byPrefix.rule.id, /^[a-z0-9]([a-z0-9-]{0,62}[a-z0-9])?$/);
  t.end();
});

t.test("familyPrefix finds what a family of names shares", (t) => {
  t.equal(familyPrefix("pr-142-api"), "pr-");
  t.equal(familyPrefix("orders-worker"), "orders-");
  t.equal(familyPrefix("svc/task/9f3"), "svc/task/");
  t.equal(familyPrefix("checkout"), undefined);
  t.equal(familyPrefix("a-1"), undefined, "too short to mean much");
  t.equal(familyPrefix(undefined), undefined);
  t.end();
});

t.test("slug gives a name the view tools accept", (t) => {
  t.equal(slug("Quiet Prod!"), "quiet-prod");
  t.equal(slug("--"), "rule");
  t.match(slug("x".repeat(80)), /^x{48}$/);
  t.end();
});

t.test("expanding, toggling and dropping", (t) => {
  const translations = collapseCategory(collapseCategory([], "sqs"), "lambda");
  t.same(expandRule(translations, "all-sqs"), [translations[1]]);
  t.notOk(hidesIsolated(translations));
  const hidden = toggleHideIsolated(translations);
  t.ok(hidesIsolated(hidden));
  t.same(toggleHideIsolated(hidden), translations);
  t.same(dropAt(hidden, 0), [translations[1], hide]);
  t.end();
});

t.test("describe puts a translation in a few words", (t) => {
  t.equal(describe(hide), "Hide unconnected");
  t.equal(describe({ type: "remove", nodes: ["a"] }), "Remove 1 node");
  t.equal(describe({ type: "remove", nodes: ["a", "b"] }), "Remove 2 nodes");
  t.equal(describe(collapseCategory([], "sqs")[0]), "Collapse all sqs");
  t.equal(
    describe(collapsePrefix([], "lambda", "pr-")[0]),
    "Collapse lambda: pr",
  );
  t.end();
});

t.test("isUnsaved and contextFor follow what is shown", (t) => {
  t.notOk(isUnsaved({ environment: "prod", translations: [] }));
  t.ok(isUnsaved({ environment: "prod", translations: [hide] }));
  t.notOk(
    isUnsaved({
      environment: "prod",
      view: "v",
      translations: [hide],
      saved: [hide],
    }),
  );
  t.ok(
    isUnsaved({
      environment: "prod",
      view: "v",
      translations: [],
      saved: [hide],
    }),
  );

  const text = contextFor(
    { environment: "prod", view: "quiet", translations: [hide], saved: [] },
    { id: "arn:aws:sqs:::orders", label: "orders", category: "sqs" },
  );
  t.match(text, "environment prod");
  t.match(text, "quiet with changes the user has not saved");
  t.match(text, JSON.stringify([hide]));
  t.match(text, "arn:aws:sqs:::orders (orders, sqs)");
  t.match(text, "show_view");
  t.match(
    contextFor({ environment: "prod", translations: [] }),
    "whole latest snapshot",
  );
  t.end();
});
