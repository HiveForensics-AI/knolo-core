---
name: zig-comptime-and-safety-modes
description: Choose appropriate Zig build optimization modes and guard comptime metaprogramming against unchecked UB in ReleaseFast.
---
# Comptime Bounds & Build Mode Safety Contracts

## Safety Mode Discipline
- Prefer `ReleaseSafe` over `ReleaseFast` for network-facing parsers and security boundaries so bounds checks, integer overflow traps, and null-unwrap assertions remain active.
- Keep `comptime` type generation shallow and explicit with `@compileError` messages for unsupported types rather than silent fallbacks.
- Never rely on `@ptrCast` alignment assumptions without `@alignCast` verification and explicit endianness helpers (`std.mem.readInt`).
