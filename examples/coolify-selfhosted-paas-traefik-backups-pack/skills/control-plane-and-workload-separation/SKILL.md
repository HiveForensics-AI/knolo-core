---
name: control-plane-and-workload-separation
description: Separate the Coolify management instance from production app/database worker servers for blast-radius safety.
---
# Control-Plane vs Workload Server Isolation & SSH Hardening

## Operational Guidance
- Run Coolify control plane on a small dedicated management VPS separate from production application and database hosts so heavy app builds or OOM spikes never take down the deployment UI or backup scheduler.
- Authenticate Coolify to worker hosts using dedicated per-server Ed25519 SSH keys restricted to management VPN/firewall allowlists and enable 2FA on all Coolify team accounts.
