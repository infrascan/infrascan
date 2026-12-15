import t from "tap";
import { validateViewsFile } from "./views";

const view = (translations: unknown[], name = "quiet") => ({
  views: [
    {
      name,
      description: "a view",
      version: 1,
      translations,
    },
  ],
});
const reduce = (rule: Record<string, unknown>) => ({ type: "reduce", rule });

t.test(
  "validateViewsFile reads glob and regex rules, and hide-isolated",
  async (t) => {
    const [quiet] = validateViewsFile(
      view([
        reduce({ id: "previews", service: "lambda", glob: "arn:*:pr-*" }),
        reduce({ id: "tasks", service: "ecs", regex: "^arn:aws:ecs:.*:task/" }),
        { type: "hide-isolated" },
      ]),
    );
    t.equal(quiet.name, "quiet");
    t.same(quiet.translations, [
      {
        type: "reduce",
        rule: { id: "previews", service: "lambda", glob: "arn:*:pr-*" },
      },
      {
        type: "reduce",
        // A regex is kept as its source text.
        rule: { id: "tasks", service: "ecs", regex: "^arn:aws:ecs:.*:task/" },
      },
      { type: "hide-isolated" },
    ]);
  },
);

t.test("validateViewsFile accepts no views", async (t) => {
  t.same(validateViewsFile({ views: [] }), []);
});

t.test("validateViewsFile names every problem", async (t) => {
  const problems = (file: unknown) => {
    try {
      validateViewsFile(file);
    } catch (err) {
      return (err as Error).message;
    }
    return t.fail("expected the file to be refused");
  };

  t.match(problems({}), /views/);
  t.match(problems({ views: [], extra: 1 }), /extra/);
  t.match(
    problems(view([], "Not Kebab")),
    /lowercase letters, digits and hyphens/,
  );
  t.match(
    problems({ views: [view([]).views[0], view([]).views[0]] }),
    /Another view is named quiet/,
  );
  t.match(problems(view([{ type: "isolate" }])), /reduce/);
  t.match(
    problems(view([reduce({ id: "r", service: "s" })])),
    /either "glob" or "regex"/,
  );
  t.match(
    problems(view([reduce({ id: "r", service: "s", glob: "a", regex: "b" })])),
    /either "glob" or "regex"/,
  );
  t.match(
    problems(view([reduce({ id: "r", service: "s", regex: "(" })])),
    /Invalid regex/,
  );
  t.match(
    problems(view([reduce({ id: "R", service: "s", glob: "a" })])),
    /lowercase letters/,
    "rule ids follow the naming rule",
  );
});
