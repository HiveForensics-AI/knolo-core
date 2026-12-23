# Capabilities and Syscall Filtering in systemd

Drop every Linux capability the daemon does not strictly require and filter kernel attack surface with seccomp-bpf via systemd directives.

## Capability minimization

- Set `CapabilityBoundingSet=` (empty) for daemons that do not bind privileged ports or manage network interfaces.
- When a non-root service must bind TCP/UDP port 80 or 443, avoid running as root: either use systemd socket activation (`systemd-socket-proxyd` / `.socket` unit) or grant strictly `CapabilityBoundingSet=CAP_NET_BIND_SERVICE` together with `AmbientCapabilities=CAP_NET_BIND_SERVICE`.
- Never keep `CAP_SYS_ADMIN`, `CAP_SYS_PTRACE`, `CAP_DAC_OVERRIDE`, or `CAP_NET_RAW` unless audited for a specific subsystem, because each expands container or host escape paths.

## Syscall filtering (`SystemCallFilter=`)

- Always pair `SystemCallArchitectures=native` with `SystemCallFilter=` so x86/32-bit compatibility syscall numbers cannot bypass 64-bit filters.
- Start with `SystemCallFilter=@system-service` and deny hazardous groups explicitly (`SystemCallFilter=~@privileged @resources @mount @module @raw-io @reboot @swap @clock @debug @obsolete`).
- Set `SystemCallErrorNumber=EPERM` during staged rollout if you want clean error logs before switching to `SIGSYS`, and inspect blocked syscalls via `journalctl` / `auditd` `SECCOMP` records (`type=1326`).
