# FFI Boundaries and Panic-Safety Invariants

Code inside `unsafe` must remain memory-safe even when a user callback, iterator, `Clone`, or `Drop` implementation panics mid-operation.

## Panic safety (exception safety)

- Never temporarily leave an owned structure in an uninitialized or double-free state across an operation that can panic (for example `ptr::read` from a `Vec` slot followed by a fallible user closure before writing back).
- Use drop guards (RAII structs whose `Drop` restores length, truncates initialized prefixes, or zeroes invariants) whenever mutating raw buffers in place across user-controlled code.
- When moving items out of a `Vec` or `Box`, set `len` to the already-valid prefix BEFORE invoking potentially panicking operations, then restore the final length only after completion.

## C FFI boundaries

- Unwinding a Rust panic across a plain `extern "C"` boundary is undefined behavior (`abort` on newer toolchains, UB on older ones); wrap every C-callable Rust entry point in `std::panic::catch_unwind` (or use `extern "C-unwind"` only when the foreign caller supports unwinding).
- Validate C strings (`CStr::from_ptr`) only when the C contract guarantees a NUL terminator within a single allocation; prefer explicit `(ptr, len)` pairs across FFI.
- Keep `CString` allocations alive for the entire duration a foreign function retains the raw `*const c_char` pointer (never write `CString::new(s)?.as_ptr()` in a temporary expression).
