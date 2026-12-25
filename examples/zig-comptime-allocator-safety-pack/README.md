# Zig Explicit Allocators, Comptime Bounds & Cross-Compilation Safety Knowledge Pack

Production engineering guidelines for Zig explicit memory ownership, allocator leak detection, comptime invariants, and deterministic cross-builds.

## Included Skills
- `zig-explicit-allocator-ownership` - Explicit Allocator Ownership, errdefer & GPA Leak Testing
- `zig-comptime-and-safety-modes` - Comptime Evaluation Bounds, Safety Checks & Undefined Behavior Traps
- `zig-cross-compile-c-abi-interop` - Deterministic Cross-Compilation, C ABI Boundaries & build.zig.zon Pins

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 05105d78d5a71e99dfaa1afb77da0830755d1b5e968b95d4909620de96f306fa`)
- Verified `stateRoot`: `sha256-c239f58f77916cce290c023d0e728845e10031ef342c918527e61575e8290fa4`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/zig-comptime-allocator-safety-pack/build.mjs
node examples/zig-comptime-allocator-safety-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
