---
name: wit-capability-boundaries-and-least-privilege
description: Isolate wasmCloud WebAssembly components with explicit WIT imports/exports and scoped capability links.
---
# WASI 0.2 WIT Capability Isolation & Explicit Link Scoping

## Operational Guidance
- Keep wasmCloud business-logic components pure against standard WASI 0.2 / WIT interfaces (wasi:http, wasi:keyvalue, wasi:messaging) and grant runtime access strictly via explicit wadm links so unlinked components have zero network or storage capability.
- Separate capability provider configuration (database URLs, bucket names, TLS certs) into named wasmCloud config/secret references rather than compiling environment credentials into .wasm binaries.
