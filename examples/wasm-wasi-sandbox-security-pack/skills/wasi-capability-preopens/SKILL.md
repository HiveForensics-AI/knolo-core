---
name: wasi-capability-preopens
description: Configure least-privilege WASI preopened directories, stdio pipes, and environment variable allowlists.
---
# WASI Capability Preopens & Path Escape Prevention

## Capability-Based Isolation
- Preopen only an explicit scratch directory with read-only or bounded-quota permissions; never preopen `/`, `$HOME`, or host secret mounts.
- Pass an explicit empty environment and allowlist only non-sensitive config variables; never inherit the host process `envp` into guest WASI modules.
- Disable host networking sockets by default; expose outbound HTTP only through a host-mediated WASI-HTTP proxy that enforces SSRF IP denylists and response byte caps.
