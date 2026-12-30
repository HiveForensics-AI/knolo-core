---
name: wasmedgec-aot-compilation-and-caching
description: Compile production WebAssembly binaries ahead-of-time with wasmedgec for near-native throughput.
---
# WasmEdge AOT Compilation (wasmedgec) & Architecture Pinning

## Operational Guidance
- Run wasmedgec during CI container builds to emit AOT-compiled .wasm native code matching the exact target CPU architecture (x86_64 vs arm64), eliminating cold-start interpreter overhead in production.
- Pin exact WasmEdge runtime and plugin versions between build-time wasmedgec and runtime nodes because AOT artifacts are ABI-coupled to the matching WasmEdge major/minor release.
