---
name: bpftool-auditing-and-resource-stats
description: Track eBPF CPU overhead and detect orphaned programs or leaked pinned maps.
---
# bpftool Live Auditing, Run-Time Stats & Map Hygiene

## Operational Guidance
- Enable kernel.bpf_stats_enabled=1 temporarily during profiling and inspect run_cnt and run_time_ns via bpftool prog show --json.
- Audit bpftool prog list and bpftool net show regularly to catch stale tc/XDP attachments left behind by crashed agents.
