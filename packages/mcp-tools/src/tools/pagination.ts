import * as z from "zod";

/**
 * The shared cursor pattern for list tools.
 *
 * Every paginated tool takes `limit` and an optional `cursor`, and responds
 * with `{ items, total, nextCursor? }`. `nextCursor` is only present while
 * items remain, so its absence tells the model the list is complete. Using one
 * contract everywhere means the model learns it once.
 *
 * The cursor is opaque to the model: base64url JSON holding the offset of the
 * next item. Offsets are safe because a snapshot's ScanState never changes and
 * the description tells the model to pass the other arguments, its graph
 * included, unchanged. Callers must list items in a stable order (e.g. graph
 * order).
 */

export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 200;

/** Spread into a tool's input schema. */
export const paginationInput = {
  limit: z
    .number()
    .int()
    .min(1)
    .max(MAX_PAGE_SIZE)
    .default(DEFAULT_PAGE_SIZE)
    .describe(
      `The maximum number of items to return, default ${DEFAULT_PAGE_SIZE}, max ${MAX_PAGE_SIZE}.`,
    ),
  cursor: z
    .string()
    .optional()
    .describe(
      "The nextCursor from the previous response. Omit for the first page; pass the other arguments unchanged.",
    ),
};

/** Append to a paginated tool's description. */
export const PAGINATION_DESCRIPTION =
  "Responds with { items, total, nextCursor }. If the response has a nextCursor, call again with it to get the next page. Prefer narrowing the filters over paging when you only need some items.";

export interface Page<T> {
  items: T[];
  total: number;
  nextCursor?: string;
}

export class InvalidCursorError extends Error {
  override name = "InvalidCursorError";

  constructor() {
    super("Invalid cursor; omit it to start from the first page.");
  }
}

export function encodeCursor(offset: number): string {
  return Buffer.from(JSON.stringify({ offset })).toString("base64url");
}

function decodeCursor(cursor: string, total: number): number {
  let offset: unknown;
  try {
    offset = (
      JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as {
        offset?: unknown;
      }
    ).offset;
  } catch {
    throw new InvalidCursorError();
  }
  if (typeof offset !== "number") {
    throw new InvalidCursorError();
  }
  const isWholeNumber = Number.isInteger(offset);
  if (!isWholeNumber || offset < 1 || offset >= total) {
    throw new InvalidCursorError();
  }
  return offset;
}

/**
 * Returns one page of `items`. Throws InvalidCursorError for a malformed or
 * out of range cursor, which the MCP server reports to the model as a tool
 * error with that message.
 */
export function paginate<T>(
  items: T[],
  { limit, cursor }: { limit: number; cursor?: string },
): Page<T> {
  const total = items.length;
  const offset = cursor == null ? 0 : decodeCursor(cursor, total);
  const end = offset + limit;
  return {
    items: items.slice(offset, end),
    total,
    ...(end < total ? { nextCursor: encodeCursor(end) } : {}),
  };
}
