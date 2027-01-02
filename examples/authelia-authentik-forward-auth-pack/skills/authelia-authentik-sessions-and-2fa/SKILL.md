---
name: authelia-authentik-sessions-and-2fa
description: Run Authelia/Authentik reliably in HA using Redis-backed sessions, PostgreSQL storage, WebAuthn/TOTP two_factor policies, and brute-force regulation.
---
# HA Sessions, 2FA & Brute-Force Protection

## Identity Operations
- Back Authelia sessions with **Redis** (with TLS/auth) and persistent state with **PostgreSQL** (never local SQLite for HA multi-replica deployments), pinning strong random `session.secret`, `storage.encryption_key`, and `identity_validation.reset_password.jwt_secret` from KMS/Vault.
- Enforce `policy: two_factor` (WebAuthn passkeys / hardware keys + TOTP) for all internet-facing admin services (`grafana`, `argocd`, `traefik`), reserving `one_factor` only for low-risk read-only portals.
- Enable `regulation` brute-force protection (`max_retries: 3`, `find_time: 2m`, `ban_time: 10m`) and verify the proxy forwards real client IPs accurately so regulation does not ban the reverse proxy itself.
