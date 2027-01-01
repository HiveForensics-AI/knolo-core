---
name: vdev-layout-ashift-and-sync-slog
description: Avoid irreversible pool alignment penalties and sync-write bottlenecks.
---
# ashift=12 Alignment, Mirror vs RAIDZ2 & PLP SLOG Sizing

## Operational Guidance
- Create OpenZFS vdevs explicitly with -o ashift=12 (or 13 for 8K NVMe) and recordsize matched to workload (16K for PostgreSQL, 128K-1M for sequential media), using mirror vdevs for random IOPS databases.
- Attach a ZIL SLOG only on enterprise power-loss-protected (PLP) NVMe drives—consumer SSDs without capacitors risk losing committed sync writes on power cut.
