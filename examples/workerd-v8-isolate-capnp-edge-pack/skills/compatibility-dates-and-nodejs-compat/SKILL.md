---
name: compatibility-dates-and-nodejs-compat
description: Pin workerd compatibilityDate and minimal compatibilityFlags explicitly for reproducible V8 API semantics.
---
# Pinned Compatibility Dates & Minimal Compatibility Flags

## Operational Guidance
- Pin compatibilityDate in every workerd Cap'n Proto Worker definition and enable only required compatibilityFlags (for example nodejs_compat when needed) so workerd binary upgrades never silently alter Web Streams or URL parsing.
- Pre-bundle ESM modules cleanly with esbuild/rollup before loading into workerd so isolate cold-start compilation stays sub-millisecond.
