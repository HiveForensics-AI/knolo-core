---
name: parca-agent-unwinding-and-frequency
description: Configure Parca Agent sampling frequency, DWARF/frame-pointer unwinding, and Kubernetes pod label relabeling.
---
# Parca Agent Unwinding Reliability & Low-Overhead Sampling

## Operational Guidance
- Compile Go, Rust, and C/C++ services with frame pointers preserved (-fno-omit-frame-pointer / -C force-frame-pointers=yes) or DWARF eh_frame tables so Parca Agent unwinds deep production stacks accurately.
- Keep Parca Agent CPU sampling at default 19 Hz with tight relabeling rules that retain namespace, pod, container, and app labels while dropping high-cardinality ephemeral labels.
