---
"@infrascan/sdk": minor
---

Scan services in parallel with `performScan`'s new `parallelism: { service: number }` option. Services are split across that many streams, each scanning one service at a time in every region, so a slow service only holds up its own stream. The default, `{ service: 1 }`, keeps scanning one service at a time.

Progress listeners should note that `regions-resolved` is now emitted before any service is scanned, and that each regional service now scans all its regions before the next service starts, so service events are grouped by service rather than by region (and interleave between services when scanned in parallel).
