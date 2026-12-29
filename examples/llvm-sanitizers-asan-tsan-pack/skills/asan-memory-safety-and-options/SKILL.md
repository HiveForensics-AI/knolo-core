# AddressSanitizer (`ASan`) Flags, Options, and Crash Triage

AddressSanitizer detects heap/stack/global buffer overflows, heap use-after-free, double-free, and stack use-after-return at ~2x CPU overhead by poisoning shadow memory redzones around allocations.

## High-signal compiler and runtime flags

- Compile and link with `-fsanitize=address -fno-omit-frame-pointer -fno-optimize-sibling-calls -g -O1` (or `-O2` for realistic optimization testing) so every crash report carries complete symbolized allocation, free, and access stack traces!
- Set production-grade CI runtime options:
  `ASAN_OPTIONS="detect_stack_use_after_return=1:strict_string_checks=1:detect_invalid_pointer_pairs=2:check_initialization_order=1:strict_init_order=1:abort_on_error=0:halt_on_error=1"`
- Remember: `ASan` + `LSan` (LeakSanitizer) can be combined cleanly with **`UBSan`** (`-fsanitize=address,undefined`) in ONE CI build, whereas `ASan` CANNOT be linked in the same binary as `TSan` or `MSan` (each requires its own dedicated CI build target!).
- Ensure `llvm-symbolizer` is on `PATH` (or `ASAN_SYMBOLIZER_PATH`) inside CI containers so reports resolve exact file paths and line numbers instead of raw hex offsets!
