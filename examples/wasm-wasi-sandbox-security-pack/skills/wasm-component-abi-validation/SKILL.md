---
name: wasm-component-abi-validation
description: Validate guest-to-host WIT boundaries, UTF-8 buffers, and panic isolation.
---
# WIT Component Model ABI & Hostcall Hardening

## Safe Hostcall Contracts
- Treat every slice, length, and enum discriminant crossing from guest linear memory to host functions as untrusted input; validate bounds and UTF-8 before allocating host buffers.
- Catch hostcall panics and translate them into structured WIT `result<T, error-code>` returns so a misbehaving guest cannot crash the host runtime.
