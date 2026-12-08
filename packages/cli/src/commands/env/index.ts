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

/** Parses the arguments after `infrascan env`: the subcommand and its own parameters. */
class EnvParser extends CommandLineParser {
  public constructor() {
    super({
      toolFilename: "infrascan env",
      toolDescription: "Manages the environments in your Infrascan store.",
    });
    this.addAction(new EnvListCmd());
    this.addAction(new EnvGetCmd());
    this.addAction(new EnvRmCmd());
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
    if (!arg.startsWith("-")) {
      positionals.push(arg);
    } else {
      options.push(arg);
      if (takesValue.has(arg) && i + 1 < rest.length) {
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
      summary: "Lists, shows and deletes the environments in your store",
      documentation:
        "Manages the environments in your Infrascan store with three subcommands: " +
        '"env list" lists the environments, "env get <environment>" shows an environment\'s accounts and snapshots, and "env rm <environment>" deletes an environment and its snapshots. ' +
        'Each takes --store to use a store somewhere else. Run "infrascan env <subcommand> --help" for its options.',
    });
    this.#args = this.defineCommandLineRemainder({
      description: "The subcommand, list, get or rm, and its arguments.",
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
