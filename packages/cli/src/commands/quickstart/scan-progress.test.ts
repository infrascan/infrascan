import t from "tap";
import type { ScanProgressEvent } from "@infrascan/sdk";
import createScanProgressRenderer from "./scan-progress";

const account = "123456789012";

function regional(
  type: "service-start" | "service-complete",
  service: string,
  regionIndex: number,
): ScanProgressEvent {
  return {
    type,
    scope: "regional",
    account,
    region: ["us-east-1", "eu-west-1"][regionIndex],
    service,
    serviceIndex: 0,
    serviceCount: 2,
    regionIndex,
    regionCount: 2,
  };
}

t.test("shows every service in progress at once", async (t) => {
  const updates: string[] = [];
  const logs: string[] = [];
  const render = createScanProgressRenderer({
    update: (text) => updates.push(text),
    log: (text) => logs.push(text),
  });

  render({ type: "account-start", account, defaultRegion: "us-east-1" });
  render(regional("service-start", "lambda", 0));
  render({
    type: "service-start",
    scope: "global",
    account,
    region: "us-east-1",
    service: "s3",
    serviceIndex: 0,
    serviceCount: 1,
  });
  t.equal(updates.at(-1), "lambda us-east-1 1/2 · s3 (global)");

  render(regional("service-complete", "lambda", 0));
  t.equal(logs.length, 1, "a service isn't done until its last region is");
  render(regional("service-start", "lambda", 1));
  t.equal(
    updates.at(-1),
    "lambda eu-west-1 2/2 · s3 (global)",
    "a service keeps its place as it moves to the next region",
  );

  render(regional("service-complete", "lambda", 1));
  t.match(logs.at(-1), /^ {2}✔ lambda · 2 region\(s\) · \d+s$/);
  t.equal(updates.at(-1), "s3 (global)", "finished services leave the line");

  render({
    type: "service-complete",
    scope: "global",
    account,
    region: "us-east-1",
    service: "s3",
    serviceIndex: 0,
    serviceCount: 1,
  });
  t.match(logs.at(-1), /^ {2}✔ s3 · global · \d+s$/);
});
