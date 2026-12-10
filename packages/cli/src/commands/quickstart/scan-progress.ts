import type { ScanProgressEvent } from "@infrascan/sdk";
import { ProgressLine, formatDuration } from "../../progress";

/**
 * Renders the SDK's scan progress events. Services are scanned in parallel, so the status line shows every service
 * in progress, and a permanent line is printed as each service finishes.
 */
export default function createScanProgressRenderer(
  progress: Pick<ProgressLine, "log" | "update">,
) {
  // Keyed by service, in the order the services started.
  const inProgress = new Map<string, string>();
  const startedAt = new Map<string, number>();
  return (event: ScanProgressEvent) => {
    switch (event.type) {
      case "account-start":
        progress.log(`Scanning account ${event.account}`);
        progress.update(`${event.account} › starting`);
        break;
      case "service-start":
        if (!startedAt.has(event.service)) {
          startedAt.set(event.service, Date.now());
        }
        inProgress.set(
          event.service,
          event.scope === "global"
            ? `${event.service} (global)`
            : `${event.service} ${event.region} ${event.regionIndex + 1}/${
                event.regionCount
              }`,
        );
        progress.update([...inProgress.values()].join(" · "));
        break;
      case "service-complete": {
        const finished =
          event.scope === "global" ||
          event.regionIndex === event.regionCount - 1;
        if (finished) {
          inProgress.delete(event.service);
          const scope =
            event.scope === "global"
              ? "global"
              : `${event.regionCount} region(s)`;
          const duration = formatDuration(
            Date.now() - (startedAt.get(event.service) ?? Date.now()),
          );
          progress.log(`  ✔ ${event.service} · ${scope} · ${duration}`);
          if (inProgress.size > 0) {
            progress.update([...inProgress.values()].join(" · "));
          }
        }
        break;
      }
      default:
        break;
    }
  };
}
