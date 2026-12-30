---
name: store-limiter-and-wasi-least-privilege
description: Enforce Wasmtime StoreLimiter memory/table caps and minimal WASI preopened directories.
---
# StoreLimiter Memory Caps & Minimal WASI Capability Grants

## Operational Guidance
- Attach a custom ResourceLimiter / StoreLimiter on every Wasmtime Store capping maximum linear memory bytes, table elements, and instance counts so a malicious module calling memory.grow cannot OOM the host process.
- Grant WASI capabilities strictly via explicit WasiCtxBuilder calls: mount only scoped read-only preopened directories, pass curated env vars, and leave host stdin/stdout/network disconnected unless explicitly required.
