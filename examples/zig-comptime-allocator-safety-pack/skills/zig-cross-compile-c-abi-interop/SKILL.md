---
name: zig-cross-compile-c-abi-interop
description: Produce reproducible cross-platform Zig artifacts with pinned build.zig.zon hashes and safe C FFI wrappers.
---
# Cross-Compilation & C ABI Interop Hygiene

## Build & FFI Contracts
- Specify explicit target triples (`-Dtarget=x86_64-linux-musl` or `aarch64-linux-gnu.2.28`) so release binaries do not accidentally bind to the build host glibc version.
- Pin all `build.zig.zon` dependencies by exact content hash and avoid mutable branch URLs.
- Validate pointer nullability, slice length, and sentinel termination (`[:0]const u8`) at every `export fn` C ABI boundary before converting to Zig slices.
