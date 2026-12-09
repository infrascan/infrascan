import t from "tap";
import { wrapHelpText } from "./help";

t.test("wraps prose at spaces only", async (t) => {
  t.same(wrapHelpText("Store to use. Default: ~/.infrascan/store.", 30), [
    "Store to use. Default:",
    "~/.infrascan/store.",
  ]);
});

t.test("keeps blank lines between paragraphs", async (t) => {
  t.same(wrapHelpText("First one.\n\nSecond\none.", 80), [
    "First one.",
    "",
    "Second one.",
  ]);
});

t.test("keeps indented lines as written", async (t) => {
  t.same(
    wrapHelpText(
      "Examples:\n  infrascan scan --env prod\n  infrascan env list",
      10,
    ),
    ["Examples:", "  infrascan scan --env prod", "  infrascan env list"],
  );
});
