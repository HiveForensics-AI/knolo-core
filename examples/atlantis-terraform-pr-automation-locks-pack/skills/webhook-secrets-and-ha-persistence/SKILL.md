---
name: webhook-secrets-and-ha-persistence
description: Harden Atlantis webhooks with HMAC secrets, TLS, least-privilege IAM roles, and persistent lock storage.
---
# Webhook HMAC Hardening, Scoped IAM & Lock Persistence

## Operational Guidance
- Protect Atlantis webhook endpoints with strong GitHub/GitLab webhook secrets, IP allowlists, and HTTPS termination while locking the Atlantis web UI behind SSO/OAuth2 proxy.
- Back Atlantis lock database with Redis (or persistent encrypted volumes with regular snapshots) and separate staging vs production Atlantis instances with isolated cloud IAM roles.
