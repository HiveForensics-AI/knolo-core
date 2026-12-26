---
name: vue-shallowref-markraw-and-computed
description: Keep Vue 3 memory and render costs low on large datasets by using shallowRef, markRaw for third-party instances, and side-effect-free computed getters.
---
# Vue 3 Reactivity Performance Tuning

## Render & Memory Hygiene
- Use `shallowRef()` for large immutable tables, GeoJSON arrays, or chart datasets (replacing the array reference on update) so Vue does not wrap tens of thousands of nested objects in deep Proxies.
- Wrap third-party stateful class instances (ECharts, Mapbox, Monaco Editor, WebSocket clients) with `markRaw()` so Proxy traps never break private fields or internal `WeakMap` lookups.
- Keep `computed()` properties 100% pure (no async calls, no mutations of other refs) and use `v-memo` + stable unique `:key` IDs (never array index on reordered lists) for large lists.
