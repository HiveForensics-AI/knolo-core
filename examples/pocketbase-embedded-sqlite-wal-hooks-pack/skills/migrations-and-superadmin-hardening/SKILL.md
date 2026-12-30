---
name: migrations-and-superadmin-hardening
description: Version PocketBase schema changes via pb_migrations and lock /_/ admin UI behind VPN or reverse-proxy ACLs.
---
# Versioned pb_migrations & Superuser UI Isolation

## Operational Guidance
- Commit generated pb_migrations files in Git and apply them automatically on startup (or via pocketbase migrate up in CI/staging) rather than hand-editing production collection schemas in the web UI.
- Restrict /_/ superuser dashboard access at the reverse proxy (Caddy/NGINX/Cloudflare Access) by IP allowlist or SSO, and back up pb_data with PocketBase scheduled S3 backups or Litestream continuous WAL streaming.
