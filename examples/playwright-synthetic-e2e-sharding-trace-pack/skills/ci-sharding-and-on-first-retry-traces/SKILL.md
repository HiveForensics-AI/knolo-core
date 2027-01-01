---
name: ci-sharding-and-on-first-retry-traces
description: Debug CI flakes in minutes without paying trace overhead on passing runs.
---
# CI Shard Parallelization, Blob Report Merging & Trace Capture

## Operational Guidance
- Split large Playwright suites across CI workers via --shard=i/N emitting blob reports merged into a single HTML report artifact.
- Configure trace: on-first-retry and video: retain-on-failure so failed CI runs attach full DOM/network timelines automatically.
