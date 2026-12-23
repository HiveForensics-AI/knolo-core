# seccomp-bpf Architecture Checks and Default-Deny Allowlists

A seccomp-bpf filter operates on raw kernel syscall numbers and scalar register arguments. Missing an architecture guard or building a denylist instead of an allowlist creates trivial sandbox escapes.

## Mandatory architecture check first

- Every seccomp BPF program MUST inspect `seccomp_data.arch` FIRST and reject mismatches (`AUDIT_ARCH_X86_64`, `AUDIT_ARCH_AARCH64`) with `SECCOMP_RET_KILL_PROCESS`.
- Without an arch check on x86_64 kernels with `CONFIG_IA32_EMULATION` or `CONFIG_X86_X32_ABI`, a sandboxed process can issue `int 0x80` or set bit 30 (`__X32_SYSCALL_BIT`) to invoke completely different syscall numbers (for example 32-bit `execve` = 11) and bypass 64-bit filters.

## Allowlist design and argument pitfalls

- Default to `SECCOMP_RET_KILL_PROCESS` (or `SECCOMP_RET_ERRNO | EPERM` for graceful degradation) and explicitly allow only the minimal syscall set required after process initialization (often `read`, `write`, `close`, `fstat`, `mmap`, `mprotect`, `munmap`, `brk`, `futex`, `clock_gettime`, `exit_group`).
- Never try to filter file paths or socket addresses via `seccomp-bpf` alone: BPF cannot dereference user-space pointer arguments, and `SECCOMP_RET_USER_NOTIF` is vulnerable to multi-threaded TOCTOU memory mutation unless paired with file-descriptor injection (`SECCOMP_ADDFD_FLAG_SEND`).
- Remember that `io_uring_setup` / `io_uring_enter` can dispatch dozens of file and network operations asynchronously outside classic per-syscall filters — block `io_uring_*` explicitly in untrusted sandboxes.
