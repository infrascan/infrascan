import type {
  CommandLineAction,
  CommandLineParser,
} from "@rushstack/ts-command-line";

/** Wraps one run of prose to `width` columns, breaking only at spaces. */
function wrapProse(prose: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of prose.trim().split(/\s+/)) {
    const fits = line.length + 1 + word.length <= width;
    if (line === "") {
      line = word;
    } else if (fits) {
      line = `${line} ${word}`;
    } else {
      lines.push(line);
      line = word;
    }
  }
  lines.push(line);
  return lines;
}

/**
 * Wraps help text to `width` columns, breaking only at spaces.
 *
 * Blank lines separate paragraphs and are kept. Indented lines are kept as
 * written, for examples and lists. Any other newline is a space.
 */
export function wrapHelpText(text: string, width: number): string[] {
  const lines: string[] = [];
  const paragraphs = text.trim().split(/\n\s*\n/);
  paragraphs.forEach((paragraph, index) => {
    if (index > 0) lines.push("");
    let prose: string[] = [];
    const flushProse = () => {
      if (prose.length > 0) lines.push(...wrapProse(prose.join(" "), width));
      prose = [];
    };
    for (const row of paragraph.split("\n")) {
      const indented = /^\s{2}/.test(row);
      if (indented) {
        flushProse();
        lines.push(row.trimEnd());
      } else {
        prose.push(row);
      }
    }
    flushProse();
  });
  return lines;
}

/** The parts of argparse's HelpFormatter that are replaced. */
interface HelpFormatter {
  _splitLines(text: string, width: number): string[];
  _fillText(text: string, width: number, indent: string): string;
}

type HelpFormatterClass = new (options: unknown) => HelpFormatter;

/** The argparse parser behind a command line parser or action. */
interface WithArgumentParser {
  _getArgumentParser(): { formatterClass: HelpFormatterClass };
}

function useParagraphs(provider: CommandLineParser | CommandLineAction): void {
  // ts-command-line keeps its argparse parser internal, and argparse folds
  // every description into one paragraph and breaks lines inside paths like
  // ~/.infrascan/store. Swapping the formatter class is the only way in.
  const parser = (
    provider as unknown as WithArgumentParser
  )._getArgumentParser();
  const Base = parser.formatterClass;
  parser.formatterClass = class ParagraphHelpFormatter extends Base {
    // eslint-disable-next-line class-methods-use-this -- overrides an argparse method
    _splitLines(text: string, width: number): string[] {
      return wrapHelpText(text, width);
    }

    _fillText(text: string, width: number, indent: string): string {
      const lines = this._splitLines(text, width);
      return lines.map((line) => (line ? `${indent}${line}` : "")).join("\n");
    }
  };
}

/**
 * Formats the help of a parser and its actions with paragraphs and wraps lines
 * only at spaces. Call it once every action has been added.
 */
export function formatHelp(parser: CommandLineParser): void {
  useParagraphs(parser);
  for (const action of parser.actions) {
    useParagraphs(action);
  }
}
