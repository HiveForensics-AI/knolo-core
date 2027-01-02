# Pointer Provenance and Aliasing Soundness

In Rust, undefined behavior occurs the instant an invalid reference is constructed, even if the reference is never dereferenced.

## Shared vs exclusive reference invariants

- Never hold two live `&mut T` references (or an `&mut T` alongside an `&T`) pointing to overlapping memory at the same time; use `UnsafeCell<T>` whenever interior mutability through a shared reference is required.
- Avoid creating intermediate references (`&*ptr` or `&mut *ptr`) solely to compute field offsets or inspect headers; use `core::ptr::addr_of!` / `addr_of_mut!` (or `&raw const` / `&raw mut` on Rust 1.82+) to stay in raw-pointer space.
- Preserve pointer provenance: prefer `ptr::with_exposed_provenance` / Strict Provenance APIs (`ptr.addr()`, `ptr.with_addr()`, `ptr.map_addr()`) over round-tripping raw pointers through `usize` casts.

## Pointer arithmetic and slice bounds

- Use `ptr.add(n)` / `ptr.offset(n)` ONLY when the entire computed byte range stays within the same single allocated object (or one byte past its end) and byte offset fits in `isize`; otherwise use `wrapping_add` / `wrapping_offset`.
- Remember that `slice::from_raw_parts(ptr, len)` requires a non-null, properly aligned `ptr` even when `len == 0` (use `NonNull::dangling().as_ptr()` for empty slices) and requires `len * size_of::<T>() <= isize::MAX`.
