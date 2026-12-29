# Identity, DynamicUser, and Privilege Dropping

Every long-running Linux service unit should drop root privileges before handling untrusted input and prevent re-escalation through setuid binaries or ambient capabilities.

## Least-privilege service identity

- Set `NoNewPrivileges=yes` so the service and all child processes cannot gain privileges via setuid/setgid executables or file capabilities.
- Prefer `DynamicUser=yes` for stateless or self-contained daemons: systemd allocates an ephemeral UID/GID, enables `PrivateTmp=yes`, `RemoveIPC=yes`, `ProtectSystem=strict`, and binds persistent storage cleanly via `StateDirectory=`, `CacheDirectory=`, `LogsDirectory=`, and `ConfigurationDirectory=`.
- When a static account is required (shared socket ownership or pre-existing files), assign a dedicated system account with `/usr/sbin/nologin` shell via `User=` and `Group=`, never `nobody`.

## Preventing privilege leakage across helper processes

- Set `RestrictSUIDSGID=yes` to block creating setuid/setgid files even inside writable state directories.
- Set `LockPersonality=yes` to forbid switching execution domains (for example 32-bit personality quirks), and `MemoryDenyWriteExecute=yes` for services without a JIT compiler.
- Set `UMask=0077` (or `0027` when a dedicated reader group needs access) so newly created logs, UNIX sockets, and SQLite databases are not world-readable.
