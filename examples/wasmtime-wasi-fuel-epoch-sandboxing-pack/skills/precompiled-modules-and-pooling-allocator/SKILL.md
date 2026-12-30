---
name: precompiled-modules-and-pooling-allocator
description: Precompile Wasm modules once per Engine and use Wasmtime pooling allocator for microsecond instantiation.
---
# AOT Module Reuse & Pooling Allocator Microsecond Startup

## Operational Guidance
- Compile or deserialize trusted .cwasm artifacts once into a shared Wasmtime Module/Component and reuse across requests rather than running Cranelift JIT compilation on every HTTP invocation.
- Enable the Wasmtime PoolingAllocationConfig for high-QPS multi-tenant plugin servers to reuse virtual memory slots deterministically and slash per-request instantiation latency to microseconds.
