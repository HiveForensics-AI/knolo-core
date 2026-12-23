# Filesystem Namespace Isolation in systemd Units

Mount-namespace directives confine what a compromised process can read or overwrite on disk without requiring a full container runtime.

## Read-only root and explicit write allowlists

- Enable `ProtectSystem=strict` to mount the entire file hierarchy read-only for the service, then grant write access solely to explicitly declared paths via `StateDirectory=`, `RuntimeDirectory=`, `LogsDirectory=`, or `ReadWritePaths=`.
- Set `ProtectHome=yes` (or `read-only` / `tmpfs` if a sub-path is needed) so `/home`, `/root`, and `/run/user` are inaccessible.
- Set `PrivateTmp=yes` to isolate `/tmp` and `/var/tmp` against symlink races and cross-service temporary file snooping.

## Kernel, device, and procfs hardening

- Set `PrivateDevices=yes` to replace `/dev` with a minimal pseudo-device set (`/dev/null`, `/dev/zero`, `/dev/urandom`) and block direct raw disk or GPU access.
- Set `ProtectKernelTunables=yes`, `ProtectKernelModules=yes`, `ProtectKernelLogs=yes`, and `ProtectControlGroups=yes` to prevent writes to `/proc/sys`, `/sys`, module loading, `dmesg`, and cgroup trees.
- Set `ProtectProc=invisible` and `ProcSubset=pid` (systemd 247+) so the daemon cannot inspect other users' process command lines or `/proc` metadata.
- Set `ProtectClock=yes` and `ProtectHostname=yes` unless the unit specifically synchronizes system time or manages hostnames.
