---
name: tailscale-ephemeral-keys-and-expiry
description: Manage ephemeral CI/autoscaling Tailscale nodes cleanly with OAuth-minted short-lived auth keys and explicit key expiry discipline.
---
# Ephemeral Nodes & Auth-Key Lifecycle

## Credential Hygiene
- Use OAuth clients (scoped to specific `tag:*` values) rather than long-lived reusable personal auth keys to provision autoscaling servers and CI runners.
- Mark ephemeral CI workers and short-lived containers with `--ephemeral` so terminated nodes auto-prune from the tailnet instead of accumulating stale peers.
- Keep node key expiry enabled for human laptops (e.g. 90-180 days) and only disable key expiry on tagged, automated infrastructure nodes.
