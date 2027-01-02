# Vue 3 Fine-Grained Reactivity, Pinia SSR Hydration Safety & shallowRef Tuning Knowledge Pack

Frontend engineering standards for Vue 3 Composition API reactivity performance, Pinia SSR request isolation, and preventing watcher/render leaks.

## Included Skills
- `vue-pinia-ssr-and-store-hygiene` - Pinia Per-Request SSR Stores, storeToRefs & Avoiding Destructuring Bugs
- `vue-shallowref-markraw-and-computed` - shallowRef/markRaw for Large Objects, Pure Computed & v-memo Lists
- `vue-watcher-cleanup-and-async-races` - Watcher onWatcherCleanup, AbortController Races & Effect Scope Disposal

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 6863841991498c39b4a5896d7f36567ba3a687f829c562631547a002258495d5`)
- Verified `stateRoot`: `sha256-3a1e0b7d60cb3f633856110431d8774444cc432c1b5af48be2fedb54fa82b304`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/vue-pinia-reactivity-perf-pack/build.mjs
node examples/vue-pinia-reactivity-perf-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
