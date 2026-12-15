import t from "tap";
import { isGraphElementsContent, isShowGraphContent } from "./contract.ts";

t.test("isShowGraphContent", async (t) => {
  t.ok(isShowGraphContent({ graph: { type: "view", environment: "prod" } }));
  [undefined, null, {}, { graph: "prod" }, { graph: [] }].forEach((value) => {
    t.notOk(isShowGraphContent(value), JSON.stringify(value));
  });
});

t.test("isGraphElementsContent", async (t) => {
  t.ok(isGraphElementsContent({ title: "prod", elements: [] }));
  [undefined, { title: "prod" }, { elements: [] }, { title: 1, elements: [] }]
    .map((value) => [value, isGraphElementsContent(value)] as const)
    .forEach(([value, ok]) => t.notOk(ok, JSON.stringify(value)));
});
