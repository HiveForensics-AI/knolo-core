---
name: dotnet-container-server-gc-and-diagnostics
description: Prevent .NET container OOMKills by tuning DOTNET_GCHeapHardLimitPercent, DATAS, and Span/ArrayPool hot-path allocations.
---
# Container GC Tuning & Low-Allocation Hot Paths

## Memory Governance
- In memory-constrained containers (<2 GB or <2 vCPU), verify Server GC vs Workstation GC (or enable DATAS dynamic adaptation on .NET 8/9) and set `DOTNET_GCHeapHardLimitPercent` (e.g. `75`) to leave native/page-cache headroom and prevent cgroup OOMKills.
- Avoid Large Object Heap (LOH, >= 85 KB) allocations on per-request paths by renting buffers from `ArrayPool<byte>.Shared` and using `ReadOnlySpan<T>` / `System.Text.Json` source generators.
- Collect live production diagnostics safely via `dotnet-counters`, `dotnet-trace`, and `dotnet-gcdump` without attaching heavy debuggers.
