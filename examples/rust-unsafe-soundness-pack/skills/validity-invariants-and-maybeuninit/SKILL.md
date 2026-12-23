# Validity Invariants, `MaybeUninit`, and Alignment

Constructing a value that violates Rust's bit-level validity rules is immediate undefined behavior regardless of how the value is subsequently used.

## Strict validity rules

- Never produce a `bool` whose byte is outside `{0, 1}`, a `char` outside valid Unicode scalar values, a null reference (`&T`/`&mut T`), an invalid enum discriminant, or an uninitialized primitive byte inside a safe type.
- Never call `mem::zeroed()` or `mem::uninitialized()` for types that contain references, `NonNull`, `NonZero*`, `bool`-less invariants, or non-zero enum tags; build incrementally inside `MaybeUninit<T>` and call `assume_init()` only after every field (not padding) has been initialized.
- Never read uninitialized bytes through `&[u8]` (including struct padding bytes) when serializing or hashing; serialize field-by-field or operate on `&[MaybeUninit<u8>]`.

## Alignment and transmutation

- Use `ptr::read_unaligned` / `ptr::write_unaligned` when decoding packed structs, wire buffers, or network frames whose pointer alignment is weaker than `align_of::<T>()`.
- Restrict `mem::transmute` to `#[repr(C)]` or `#[repr(transparent)]` types with proven identical layout, alignment, and validity domains; never rely on `#[repr(Rust)]` field ordering across compilations.
