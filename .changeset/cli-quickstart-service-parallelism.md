---
"@infrascan/cli": minor
---

quickstart scans 3 services at a time by default, and takes `--service-parallelism <count>` to change how many. A slow service only holds up its own stream. The status line shows every service in progress, and a line is printed as each service finishes.
