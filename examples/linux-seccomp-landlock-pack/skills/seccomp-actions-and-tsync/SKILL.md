# seccomp Return Actions, Multi-Thread TSYNC, and Logging

Choosing the wrong seccomp return action or installing a filter after spawning worker threads leaves bypass windows open.

## Return action selection

- Prefer `SECCOMP_RET_KILL_PROCESS` (Linux 4.14+) over `SECCOMP_RET_KILL_THREAD`: killing only one thread can leave sibling threads running in an inconsistent state or allow a rogue thread to probe syscalls without terminating the supervisor's worker.
- Use `SECCOMP_RET_ERRNO | (EPERM & SECCOMP_RET_DATA)` selectively for benign libc probes (such as `statx`, `rseq`, or `getrandom` fallbacks) where terminating the process would break normal runtime startup, while keeping `KILL_PROCESS` as the default fallback for dangerous calls (`execve`, `ptrace`, `bpf`, `mount`, `unshare`).
- Avoid `SECCOMP_RET_TRACE` without controlling `PTRACE_O_TRACESECCOMP` and preventing untrusted `ptrace` attachment; prefer `SECCOMP_RET_LOG` solely during temporary profile discovery.

## Thread synchronization and `NO_NEW_PRIVS`

- Call `prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0)` before installing any unprivileged seccomp filter so `CAP_SYS_ADMIN` is not required and exec'd binaries cannot re-elevate via setuid bits.
- Install the filter BEFORE spawning worker threads whenever possible; if threads already exist, use `seccomp(SECCOMP_SET_MODE_FILTER, SECCOMP_FILTER_FLAG_TSYNC, &prog)` and fail closed if `TSYNC` returns a conflicting thread ID.
