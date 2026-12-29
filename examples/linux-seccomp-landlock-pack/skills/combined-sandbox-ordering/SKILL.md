# Defense-in-Depth Sandbox Initialization Order

Landlock and seccomp complement each other: Landlock enforces object-level filesystem and TCP port policy, while seccomp shrinks the kernel syscall attack surface. Ordering mistakes break startup or weaken isolation.

## Recommended startup sequence

1. Complete privileged or wide-filesystem bootstrap work first: load configuration, open TLS certificates, resolve listening sockets, and warm caches.
2. Drop root privileges (`setgroups(0, NULL)`, `setgid`, `setuid`) and clear ambient/effective capabilities if the process started privileged.
3. Call `prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0)` (required by both unprivileged Landlock and unprivileged seccomp).
4. Apply Landlock restrictions (`landlock_create_ruleset` -> `landlock_add_rule` -> `landlock_restrict_self` -> `close(ruleset_fd)`) BEFORE installing the seccomp filter so `landlock_*` syscalls do not need to remain on the runtime seccomp allowlist!
5. Install the final seccomp-bpf filter (`SECCOMP_SET_MODE_FILTER` with `TSYNC` if multi-threaded), permanently blocking `landlock_*`, `prctl`, `seccomp`, `ptrace`, `execve`, and `io_uring_*` for the remainder of the process lifetime.

## Verification checklist

- Verify `/proc/self/status` reports `NoNewPrivs: 1` and `Seccomp: 2` (filter mode).
- Add negative integration tests confirming that reading `/etc/shadow`, writing outside the allowed workdir, and invoking a disallowed syscall (`unshare` or `mount`) fail deterministically inside the sandboxed worker.
