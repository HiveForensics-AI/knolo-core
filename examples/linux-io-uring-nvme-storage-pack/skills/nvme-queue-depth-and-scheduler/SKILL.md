---
name: nvme-queue-depth-and-scheduler
description: Tune NVMe blk-mq queues, discard/TRIM policies, and over-provisioning to stabilize tail latency.
---
# NVMe Queue Depth, Scheduler Choice & Write Amplification Control

## Tail-Latency Stabilization
- Keep `none` (noop) I/O scheduler on enterprise NVMe devices with deep per-CPU submission queues; monitor `iostat -xz` `await` and `aqu-sz` to spot queue saturation before p99 spikes.
- Avoid synchronous `-o discard` mount options on write-heavy databases; run periodic `fstrim` off-peak and maintain 15-20% SSD free space to curb NAND garbage-collection stalls.
