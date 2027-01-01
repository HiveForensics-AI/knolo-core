---
name: api-token-scoping-and-systemd-hardening
description: Integrate GoatCounter stats into dashboards safely under a minimal systemd sandbox.
---
# Read-Only API Tokens & systemd Isolation

## Operational Guidance
- Scope GoatCounter API tokens to read-only stats permissions for dashboards and never expose write/site-admin tokens in client-side JavaScript.
- Run GoatCounter under a dedicated unprivileged systemd user with ProtectSystem=strict, ReadWritePaths limited to the DB directory, and NoNewPrivileges=yes.
