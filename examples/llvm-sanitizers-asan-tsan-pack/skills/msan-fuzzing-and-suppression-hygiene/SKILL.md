# MemorySanitizer (`MSan`), Fuzzing, and Suppression Hygiene

MemorySanitizer (`-fsanitize=memory`) catches reads of uninitialized heap and stack memory (a classic info-leak and branch-corruption vulnerability) — but requires ALL linked libraries (including `libc++` / `zlib`) to be compiled with MSan instrumentation!

## MSan and fuzzing discipline

- Never run an MSan-instrumented C++ binary against an uninstrumented system `libstdc++` — uninstrumented library code writes memory without clearing MSan shadow bits, flooding reports with false positives! Build or mount an MSan-instrumented `libc++` + `libc++abi` and pass `-fsanitize-memory-track-origins=2` to trace the exact allocation site of the uninitialized value.
- Pair **`libFuzzer`** (`-fsanitize=fuzzer,address,undefined`) with your wire parsers, decoders, and untrusted-input entry points in CI (short regression corpus run on every PR + continuous fuzzing overnight) — fuzzing multiplied by ASan/UBSan catches parser bugs unit tests never reach!
- Audit sanitizer suppression files (`LSAN_OPTIONS=suppressions=...`, `TSAN_OPTIONS=suppressions=...`) quarterly: allow suppressions strictly for confirmed unfixable third-party OS/driver bugs with a linked issue number, NEVER suppress leaks or races inside first-party code!
