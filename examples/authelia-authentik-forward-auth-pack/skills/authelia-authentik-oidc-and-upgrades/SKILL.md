---
name: authelia-authentik-oidc-and-upgrades
description: Keep Authelia and Authentik OIDC deployments secure and upgrade-safe with PKCE, Argon2id hashing, exact redirect_uris, and config validation.
---
# OIDC Clients & Upgrade Safety

## Maintenance
- Register OIDC clients with **exact** `redirect_uris` (never wildcards), enforce `require_pkce: true` (`S256`), and pin explicit `authorization_policy: two_factor` per client.
- Run `authelia validate-config --config configuration.yml` in CI before rolling container updates (and always snapshot PostgreSQL before Authentik major version upgrades).
- Configure dedicated SMTP/notification credentials and test password-reset / MFA-recovery flows before locking out legacy basic auth.
