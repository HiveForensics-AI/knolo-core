# `Send`/`Sync` Proofs, `SAFETY` Contracts, and Miri

Safe abstractions wrapping `unsafe` code must be sound for EVERY possible safe caller, including concurrent threads and hostile trait implementations.

## `unsafe impl Send` and `unsafe impl Sync`

- Verify `T: Send` before implementing `Send` for a container owning `T`, and verify `T: Sync` before allowing shared concurrent reads across threads; raw pointers (`*const T`, `*mut T`) intentionally opt out of both traits so you must prove synchronization explicitly.
- Never implement `Sync` for a type with unsynchronized interior mutability (`Cell`, `RefCell`, raw `UnsafeCell` mutation without atomics or locks) or for wrappers around non-thread-safe C libraries.
- Never trust safe traits (`Ord`, `Eq`, `Hash`, `Deref`, `ExactSizeIterator`) for memory safety: a buggy `Ord` or `ExactSizeIterator` in safe Rust may produce wrong logic, never out-of-bounds memory access.

## Documentation and dynamic UB testing

- Require a `// SAFETY:` comment above every `unsafe` block citing the exact preconditions and why they hold, and a `# Safety` rustdoc section on every `unsafe fn`.
- Run `cargo +nightly miri test` with `-Zmiri-strict-provenance` and `-Zmiri-symbolic-alignment-check` (and `-Zmiri-tree-borrows` when checking experimental aliasing) in CI for every pure-Rust `unsafe` crate, complemented by AddressSanitizer / ThreadSanitizer on FFI harnesses.
