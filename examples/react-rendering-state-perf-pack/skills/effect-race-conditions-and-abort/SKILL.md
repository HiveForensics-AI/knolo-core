---
name: effect-race-conditions-and-abort
description: Eliminate stale async responses with AbortController and remove redundant derived-state effects.
---
# useEffect Fetch Cancellation, Stale Closures & Derived State

## Async Cleanup & State Hygiene
- Compute derived values directly during render (or via `useMemo` when genuinely expensive) instead of mirroring props into state inside `useEffect`, avoiding double-render flickers.
- Pair every async data fetch in an effect with an `AbortController` (or a `cancelled` boolean flag in cleanup) so slow earlier responses cannot overwrite newer query results.
