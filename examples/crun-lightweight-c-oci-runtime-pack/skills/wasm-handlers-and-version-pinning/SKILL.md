---
name: wasm-handlers-and-version-pinning
description: Pin crun builds cleanly across node images and isolate optional WasmEdge/Wasmtime handlers.
---
# Node-Fleet Runtime Pinning & Optional Wasm Handler Isolation

## Operational Guidance
- Keep crun versions uniform across worker node AMIs/images and test kernel + crun minor bumps together in canary node pools before rolling fleet-wide updates.
- If enabling crun Wasm handlers (crun-wasm with WasmEdge or Wasmtime), bind them to dedicated RuntimeClass annotations rather than auto-detecting untrusted annotations on general-purpose worker pools.
