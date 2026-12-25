---
name: zig-explicit-allocator-ownership
description: Prevent memory leaks and double-frees in Zig by threading std.mem.Allocator explicitly and pairing allocations with errdefer.
---
# Zig Explicit Allocator Ownership & Leak Detection

## Memory Safety Rules
- Accept `allocator: std.mem.Allocator` in every allocating API rather than hiding global allocators, and document whether the caller owns the returned slice.
- Pair every fallible allocation with an immediate `errdefer allocator.free(buf)` (or `ArenaAllocator` scoped to a single request) so partial initialization errors never leak.
- Run unit tests under `std.testing.allocator` (backed by leak-checking `GeneralPurposeAllocator`) and fail CI on any leaked byte or invalid free.
