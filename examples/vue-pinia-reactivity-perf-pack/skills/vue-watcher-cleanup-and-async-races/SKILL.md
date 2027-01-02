---
name: vue-watcher-cleanup-and-async-races
description: Eliminate stale async responses and memory leaks in Vue 3 composables with onWatcherCleanup, AbortController, and onUnmounted teardown.
---
# Async Race Prevention & Lifecycle Cleanup

## Lifecycle Safety
- Cancel superseded async fetches inside `watch()` / `watchEffect()` using `onWatcherCleanup(() => controller.abort())` (or `onCleanup` callback) so slower earlier requests never overwrite newer search results.
- Remove global `window`/`document` event listeners, `ResizeObserver`s, and timers inside `onUnmounted` or `onScopeDispose` inside custom composables.
- Avoid `watch(..., { deep: true })` on huge reactive trees; watch explicit getter functions (`() => state.selectedId`) instead.
