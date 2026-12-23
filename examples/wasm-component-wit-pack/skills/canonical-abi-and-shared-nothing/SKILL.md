# Canonical ABI and Shared-Nothing Memory Isolation

Unlike classic C FFI or shared-memory WASM linking, every WebAssembly Component has its own private linear memory isolated from both the host and every other composed component.

## Security and performance invariants of the Canonical ABI

- Values crossing component boundaries (`string`, `list<u8>`, `record`) are explicitly **lifted** and **lowered** (copied and validated for UTF-8 / discriminant / bounds) via `cabi_realloc` — neither component can corrupt the other's heap pointers or bypass type safety via aliased mutable buffers!
- Because boundary crossings copy buffers, design coarse-grained WIT calls (batch payloads or stream chunks via `wasi:io/streams`) instead of calling across the component boundary once per byte or per loop iteration.
- Compose multi-language components cleanly with `wasm-tools compose` / `wac` while auditing the resulting component's final imports (`wasm-tools component wit <out.wasm>`) to prove ZERO unexpected ambient capabilities leaked through transitive dependencies!
