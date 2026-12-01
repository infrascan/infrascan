import type { ScanProgressEvent } from "@infrascan/sdk";
import { ProgressLine, formatDuration } from "../../progress";

/**
 * Renders the SDK's scan progress events onto a single status line, with a permanent line per completed region.
 */
export default function createScanProgressRenderer(progress: ProgressLine) {
  let sectionStartedAt = Date.now();
  return (event: ScanProgressEvent) => {
    switch (event.type) {
      case "account-start":
        progress.log(`Scanning account ${event.account}`);
        progress.update(`${event.account} › starting`);
        break;
      case "service-start":
        if (event.serviceIndex === 0) {
          sectionStartedAt = Date.now();
        }
        if (event.scope === "global") {
          progress.update(
            `${event.account} › global › ${event.service} (${
              event.serviceIndex + 1
            }/${event.serviceCount})`,
          );
        } else {
          progress.update(
            `${event.account} › ${event.region} [${event.regionIndex + 1}/${
              event.regionCount
            }] › ${event.service} (${event.serviceIndex + 1}/${
              event.serviceCount
            })`,
          );
        }
        break;
      case "service-complete":
        if (event.serviceIndex === event.serviceCount - 1) {
          const label = event.scope === "global" ? "global" : event.region;
          progress.log(
            `  ✔ ${label} · ${event.serviceCount} services · ${formatDuration(
              Date.now() - sectionStartedAt,
            )}`,
          );
        }
        break;
      default:
        break;
    }
  };
}
