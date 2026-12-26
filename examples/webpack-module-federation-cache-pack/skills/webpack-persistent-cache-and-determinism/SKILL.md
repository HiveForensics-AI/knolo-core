---
name: webpack-persistent-cache-and-determinism
description: Accelerate Webpack 5 rebuilds safely using cache.type='filesystem', buildDependencies invalidation, and deterministic chunkIds.
---
# Persistent Caching & Long-Term Browser Caching

## Build & Cache Determinism
- Enable `cache: { type: 'filesystem', buildDependencies: { config: [__filename] } }` and key CI caches on `package-lock.json` + webpack config hashes so stale loader outputs never poison builds.
- Set `optimization.moduleIds = 'deterministic'`, `chunkIds = 'deterministic'`, `runtimeChunk: 'single'`, and `[contenthash:8]` filenames so editing one feature module does not invalidate vendor chunk hashes.
- Externalize or isolate `DefinePlugin` build timestamps from JS chunks to preserve byte-identical content hashes.
