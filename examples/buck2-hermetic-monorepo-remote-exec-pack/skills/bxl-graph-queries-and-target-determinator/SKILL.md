---
name: bxl-graph-queries-and-target-determinator
description: Use Buck2 BXL and cquery/uquery to run minimal affected-target test sets on pull requests.
---
# BXL Affected-Target Selection & Build-Graph Profiling

## Operational Guidance
- Drive PR CI with Buck2 BXL or target-determinator graph diffs (rdeps over changed files) rather than building //..., keeping PR feedback under minutes even in multi-million-line monorepos.
- Inspect buck2 log critical-path regularly to break serialized bottleneck targets (for example monolithic generated protobuf libraries) into fine-grained parallel build units.
