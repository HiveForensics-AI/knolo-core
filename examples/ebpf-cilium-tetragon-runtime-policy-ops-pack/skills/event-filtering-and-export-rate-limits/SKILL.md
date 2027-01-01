---
name: event-filtering-and-export-rate-limits
description: Keep eBPF telemetry CPU overhead minimal on high-density Kubernetes nodes.
---
# Kernel-Side Event Filtering & Export Rate-Limiting

## Operational Guidance
- Filter noisy binaries and benign paths inside eBPF matchers rather than post-filtering in user space to minimize perf/ring-buffer copies.
- Configure Tetragon export-file-max-size-mb and export-rate-limit while monitoring tetragon_events_total and ring-buffer lost-event counters.
