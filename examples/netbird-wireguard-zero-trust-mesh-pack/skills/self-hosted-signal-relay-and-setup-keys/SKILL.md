---
name: self-hosted-signal-relay-and-setup-keys
description: Harden self-hosted NetBird Signal/Relay servers and use ephemeral, scoped setup keys for CI/server onboarding.
---
# Self-Hosted Relay Resilience & Scoped Setup Key Hygiene

## Operational Guidance
- Keep NetBird Signal and Coturn/Relay reachable over both UDP and TCP/443 TLS so peers behind strict corporate NATs fall back cleanly when direct WireGuard UDP hole-punching is blocked.
- Provision servers with reusable or single-use NetBird setup keys pinned to narrow auto-groups, short expiration windows, and ephemeral=true for autoscaling nodes so terminated instances auto-prune cleanly.
