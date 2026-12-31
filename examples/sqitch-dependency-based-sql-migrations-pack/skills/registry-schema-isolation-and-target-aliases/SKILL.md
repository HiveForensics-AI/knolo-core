---
name: registry-schema-isolation-and-target-aliases
description: Keep Sqitch's metadata registry in a dedicated schema and store credentials strictly in environment/pgpass.
---
# Isolated Registry Schema & Credential-Free Target Config

## Operational Guidance
- Keep Sqitch's tracking tables in the dedicated sqitch registry schema (never mixed into public) and configure named targets in sqitch.conf without embedding passwords (use .pgpass, IAM auth, or env vars).
- Inspect sqitch status and sqitch log --max-count 10 before deploying production windows to confirm zero unapplied or diverged manual changes.
