import { createRequire } from "node:module";
import { CommandLineAction } from "@rushstack/ts-command-line";

// Both src/commands/version.ts and the bundled dist/index.mjs resolve
// ../package.json relative to their own location, which lands on the
// package root in each case.
const { version } = createRequire(import.meta.url)("../package.json") as {
  version: string;
};

export default class VersionCmd extends CommandLineAction {
  readonly #version = version;

  public constructor() {
    super({
      actionName: "version",
      summary: "Prints the Infrascan CLI version",
      documentation: "Prints the installed version of the Infrascan CLI.",
    });
  }

  protected async onExecute(): Promise<void> {
    console.log(this.#version);
  }
}
