---
name: capnp-service-bindings-and-egress-isolation
description: Wire self-hosted workerd services with explicit Cap'n Proto bindings and deny unrestricted external network egress.
---
# Cap'n Proto Service Graphs & Zero-Ambient Egress Sandboxing

## Operational Guidance
- Compose multi-worker self-hosted workerd deployments using explicit Cap'n Proto service bindings instead of loopback HTTP calls so inter-worker RPC executes in-process with zero TCP overhead.
- Configure workerd external network blocks explicitly with narrow allow/deny CIDR rules (blocking RFC1918 and cloud metadata 169.254.169.254) so untrusted JS/Wasm isolates cannot execute SSRF against internal host services.
