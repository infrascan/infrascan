/* eslint-disable max-classes-per-file -- the env action and the parser it delegates to */
import {
  CommandLineAction,
  CommandLineParameterKind,
  CommandLineParser,
  CommandLineRemainder,
} from "@rushstack/ts-command-line";
import EnvGetCmd from "./get";
import EnvListCmd from "./list";
import EnvRmCmd from "./rm";
import { formatHelp } from "../../help";

/** Parses the arguments after `infrascan env`: the subcommand and its own parameters. */
class EnvParser extends CommandLineParser {
  public constructor() {
    super({
      toolFilename: "infrascan env",
      toolDescription: "Manage the environments in your store.",
      toolEpilog: 'Run "infrascan env <subcommand> -h" for its options.',
    });
    this.addAction(new EnvListCmd());
    this.addAction(new EnvGetCmd());
    this.addAction(new EnvRmCmd());
    formatHelp(this);
  }
}

/**
 * Moves a subcommand's options ahead of its positional arguments. The command
 * line parser has no positional parameters, so subcommands read them from a
 * remainder, which would also swallow any option after them: `rm prod --yes`
 * becomes `rm --yes prod`.
 */
export function hoistOptions(
  parser: CommandLineParser,
  args: readonly string[],
): string[] {
  const [actionName, ...rest] = args;
  const action = actionName != null ? parser.tryGetAction(actionName) : null;
  if (action == null) return [...args];

  const takesValue = new Set(
    action.parameters
      .filter((parameter) => parameter.kind !== CommandLineParameterKind.Flag)
      .flatMap((parameter) => [parameter.longName, parameter.shortName])
      .filter((name): name is string => name != null),
  );
  const options: string[] = [];
  const positionals: string[] = [];
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    if (arg === "--") {
      positionals.push(...rest.slice(i + 1));
      break;
    }
    const isOption = arg.startsWith("-");
    if (!isOption) {
      positionals.push(arg);
    } else {
      options.push(arg);
      const optionTakesValue = takesValue.has(arg);
      if (optionTakesValue && i + 1 < rest.length) {
        i += 1;
        options.push(rest[i]);
      }
    }
  }
  return [actionName, ...options, ...positionals];
}

export default class EnvCmd extends CommandLineAction {
  readonly #args: CommandLineRemainder;

  public constructor() {
    super({
      actionName: "env",
      summary: "List, show and delete saved environments",
      documentation: [
        "Manage the environments in your store.",
        [
          "Subcommands:",
          "  list        list environments",
          "  get NAME    show an environment's accounts and snapshots",
          "  rm NAME     delete an environment and its snapshots",
        ].join("\n"),
        'Run "infrascan env <subcommand> -h" for its options.',
      ].join("\n\n"),
    });
    this.#args = this.defineCommandLineRemainder({
      description: "Subcommand and its arguments.",
    });
  }

  protected async onExecute(): Promise<void> {
    const parser = new EnvParser();
    // Errors propagate to the top-level parser, which prints them and exits
    // with a nonzero status.
    await parser.executeWithoutErrorHandlingAsync(
      hoistOptions(parser, this.#args.values),
    );
  }
}
