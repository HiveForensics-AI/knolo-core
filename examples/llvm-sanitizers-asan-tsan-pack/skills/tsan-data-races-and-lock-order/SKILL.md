# ThreadSanitizer (`TSan`) Data Race and Deadlock Detection

ThreadSanitizer (`-fsanitize=thread`) instruments memory accesses and synchronization primitives (`pthread_mutex`, `std::atomic`, C11 atomics) to detect C/C++ data races and lock-order inversions (potential deadlocks) with near-zero false positives.

## Operating TSan reliably in CI

- Compile AND link ALL project code (including test harnesses) with `-fsanitize=thread -g -O1 -fno-omit-frame-pointer` and run with `TSAN_OPTIONS="halt_on_error=1:second_deadlock_stack=1:history_size=7"`.
- Remember: in C/C++ (just like Go), there is NO such thing as a "benign" data race — unsynchronized concurrent read/write of a plain `bool` or `int` is full undefined behavior! Replace unsynchronized flags with `std::atomic<T>` (with explicit `memory_order_acquire` / `memory_order_release` or `seq_cst`).
- Watch out for custom assembly locks, futex wrappers, or third-party C libraries compiled WITHOUT `-fsanitize=thread`: TSan cannot see synchronization happening inside uninstrumented binaries (which is the main cause of spurious reports in mixed C/C++ builds — annotate custom locks via `__tsan_acquire`/`__tsan_release` or build dependencies from source with TSan!).
- On modern Linux kernels with high ASLR entropy (`vm.mmap_rnd_bits=32`), older LLVM TSan runtimes can crash at startup (`FATAL: ThreadSanitizer: unexpected memory mapping`); keep LLVM updated (LLVM 18+) or run CI containers with compatible `mmap_rnd_bits`.
