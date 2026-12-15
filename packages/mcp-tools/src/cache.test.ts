import t from "tap";
import { recent } from "./cache";

function counting() {
  const loads: string[] = [];
  const load = (key: string) => async () => {
    loads.push(key);
    return `${key} loaded`;
  };
  return { loads, load };
}

t.test("recent loads each key once, sharing a load in flight", async (t) => {
  const { loads, load } = counting();
  const remember = recent<string>(2);

  const [first, second] = await Promise.all([
    remember("a", load("a")),
    remember("a", load("a")),
  ]);
  t.equal(first, "a loaded");
  t.equal(second, "a loaded");
  t.equal(await remember("a", load("a")), "a loaded");
  t.same(loads, ["a"]);
});

t.test("recent drops the key read longest ago", async (t) => {
  const { loads, load } = counting();
  const remember = recent<string>(2);

  await remember("a", load("a"));
  await remember("b", load("b"));
  // Reading a makes b the one read longest ago.
  await remember("a", load("a"));
  await remember("c", load("c"));
  t.same(loads, ["a", "b", "c"]);

  await remember("a", load("a"));
  await remember("c", load("c"));
  t.same(loads, ["a", "b", "c"], "a and c are still remembered");
  await remember("b", load("b"));
  t.same(loads, ["a", "b", "c", "b"], "b was dropped");
});

t.test("recent does not remember a failed load", async (t) => {
  const remember = recent<string>(2);
  let attempts = 0;
  const load = async () => {
    attempts += 1;
    if (attempts === 1) throw new Error("not yet");
    return "loaded";
  };

  await t.rejects(remember("a", load), { message: "not yet" });
  t.equal(await remember("a", load), "loaded");
  t.equal(await remember("a", load), "loaded");
  t.equal(attempts, 2);
});

t.test("recent does not remember undefined", async (t) => {
  const remember = recent<string | undefined>(2);
  let attempts = 0;
  const load = async () => {
    attempts += 1;
    return attempts === 1 ? undefined : "loaded";
  };

  t.equal(await remember("a", load), undefined);
  t.equal(await remember("a", load), "loaded");
  t.equal(attempts, 2);
});
