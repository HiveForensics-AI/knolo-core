---
name: zero-copy-ipc-alignment-and-dictionaries
description: Preserve zero-copy Arrow IPC reads with aligned buffers, stable schemas, and explicit reference counting.
---
# Arrow IPC 64-Byte Alignment, Dictionary Deltas & Buffer Ownership

## Zero-Copy Safety & Schema Hygiene
- Maintain 64-byte buffer alignment in IPC streams and Arrow C Data Interface exports so SIMD kernels (AVX2/NEON) never fall back to unaligned copies.
- Avoid unbounded dictionary replacement batches in long-lived streams; either pre-unify dictionary IDs or fall back to plain `Utf8View` / `BinaryView` for high-cardinality strings.
- Track custom `MemoryPool` high-water marks and release `ArrowArray`/`ArrowSchema` C callbacks strictly once to prevent native RSS leaks across Python/Rust FFI boundaries.
