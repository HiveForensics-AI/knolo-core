---
name: concurrent-transitions-and-virtualization
description: Keep Interaction to Next Paint (INP) under 200 ms using startTransition and windowed list virtualization.
---
# useTransition Responsiveness, List Virtualization & INP Budgets

## Interaction Latency Budgets
- Wrap heavy filter or tab state updates in `startTransition` while keeping text input state urgent so typing never stutters under large table updates.
- Virtualize lists exceeding ~200 DOM rows with fixed or measured row heights and verify with React Profiler flamegraphs that main-thread commit work stays below 16 ms per frame.
