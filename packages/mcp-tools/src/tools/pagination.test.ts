import { test } from "tap";
import {
  encodeCursor,
  InvalidCursorError,
  paginate,
  type Page,
} from "./pagination";

const items = Array.from({ length: 7 }, (_, i) => i);

/** Follows nextCursor until it is absent, returning every page. */
function allPages<T>(values: T[], limit: number): Page<T>[] {
  const pages = [paginate(values, { limit })];
  while (pages[pages.length - 1].nextCursor != null) {
    pages.push(
      paginate(values, { limit, cursor: pages[pages.length - 1].nextCursor }),
    );
  }
  return pages;
}

test("paginate — returns the first page with a cursor to the next", (t) => {
  const page = paginate(items, { limit: 3 });
  t.same(page.items, [0, 1, 2]);
  t.equal(page.total, 7);
  t.type(page.nextCursor, "string");
  t.end();
});

test("paginate — the pages together hold every item exactly once", (t) => {
  const pages = allPages(items, 3);
  t.equal(pages.length, 3);
  t.same(
    pages.flatMap((page) => page.items),
    items,
  );
  t.equal(pages[2].nextCursor, undefined, "last page has no cursor");
  t.end();
});

test("paginate — no cursor when the last page is exactly full", (t) => {
  const pages = allPages(items.slice(0, 6), 3);
  t.equal(pages.length, 2);
  t.equal(pages[1].nextCursor, undefined);
  t.end();
});

test("paginate — a list within the limit fits on one page", (t) => {
  t.same(paginate(items, { limit: 50 }), { items, total: 7 });
  t.same(paginate([], { limit: 50 }), { items: [], total: 0 });
  t.end();
});

test("paginate — rejects malformed and out of range cursors", (t) => {
  const invalid = [
    "not-a-cursor",
    Buffer.from('{"offset":"3"}').toString("base64url"),
    Buffer.from('{"offset":1.5}').toString("base64url"),
    encodeCursor(0),
    encodeCursor(-1),
    encodeCursor(7),
  ];
  for (const cursor of invalid) {
    t.throws(
      () => paginate(items, { limit: 3, cursor }),
      InvalidCursorError,
      cursor,
    );
  }
  t.end();
});
