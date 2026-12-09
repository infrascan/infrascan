import t from "tap";
import {
  CommandLineAction,
  CommandLineParser,
} from "@rushstack/ts-command-line";
import { formatHelp, wrapHelpText } from "./help";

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

class DemoAction extends CommandLineAction {
  public constructor() {
    super({
      actionName: "demo",
      summary: "Run a demo",
      documentation: "Run a demo.\n\nExamples:\n  demo --store ./store",
    });
    this.defineStringParameter({
      parameterLongName: "--store",
      argumentName: "PATH_TO_STORE",
      description: "Store to use. Default: ~/.infrascan/store.",
    });
  }

  // eslint-disable-next-line class-methods-use-this
  protected async onExecute(): Promise<void> {}
}

class DemoParser extends CommandLineParser {
  public constructor() {
    super({ toolFilename: "demo-cli", toolDescription: "A demo." });
    this.addAction(new DemoAction());
    formatHelp(this);
  }
}

t.test("formats an action's --help with paragraphs", async (t) => {
  // Help wraps to the terminal width: narrow enough to wrap the store path.
  const columns = process.env.COLUMNS;
  process.env.COLUMNS = "60";
  let output = "";
  const write = process.stdout.write.bind(process.stdout);
  process.stdout.write = ((chunk: string) => {
    output += chunk;
    return true;
  }) as typeof process.stdout.write;
  try {
    await new DemoParser().executeWithoutErrorHandlingAsync(["demo", "--help"]);
  } finally {
    process.stdout.write = write;
    if (columns == null) {
      delete process.env.COLUMNS;
    } else {
      process.env.COLUMNS = columns;
    }
  }

  t.match(output, /\nRun a demo\.\n\nExamples:\n {2}demo --store \.\/store\n/);
  t.match(output, /~\/\.infrascan\/store\./, "the path is not split");
});
