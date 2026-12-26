---
name: esbuild-treeshaking-metafile-and-sourcemaps
description: Keep esbuild output small and debuggable using metafile audits, sideEffects:false, and external/linked source maps.
---
# Tree Shaking & Bundle Diagnostics

## Size & Debuggability
- Enable `metafile: true` and run `esbuild.analyzeMetafile()` in CI to inspect exact per-dependency byte contributions and catch accidental server-only or polyfill imports in client bundles.
- Mark side-effect-free modules via `"sideEffects": false` and annotate top-level helper calls with `/* @__PURE__ */` where necessary so dead code drops cleanly.
- Emit `sourcemap: 'external'` (or `'linked'` for internal servers) rather than `'inline'` in production so minified bundles stay compact while stack traces remain symbolicated.
