# Capability-Based WASI 0.2 (Preview 2) Sandboxing

WASI 0.2 enforces strict object-capability security: a component has ZERO ambient access to the host filesystem, environment variables, system clock, randomness, or network sockets unless the host explicitly links those interfaces!

## Tight host capability grants

- **Filesystem (`wasi:filesystem/preopens`)**: mount strictly specific subdirectories with explicit read-only directory/file permissions (`DirPerms::READ`, `FilePerms::READ`), NEVER mount `/` or `$HOME`, and rely on the runtime's `openat`-based confinement against `..` and symlink escapes.
- **Networking (`wasi:http/outgoing-handler`, `wasi:sockets`)**: omit networking imports completely for pure transform/validation plugins; when HTTP egress is required, wrap the host `outgoing-handler` with a strict URL/IP/redirect allowlist (blocking loopback, link-local, RFC1918, and `169.254.169.254` SSRF) and bounded response byte caps!
- **Determinism**: for reproducible build or verification plugins, omit `wasi:clocks/wall-clock` and `wasi:random/random` (or supply deterministic fixed stubs) so identical inputs produce bit-identical outputs across machines.
