---
name: replicator-checkpointing-and-admin-party-lockdown
description: Replicate safely across clusters over HTTPS with dedicated least-privilege sync users.
---
# Continuous _replicator Hygiene & Auth Hardening

## Operational Guidance
- Bind Erlang distribution (epmd) to private cluster interfaces with a strong random cookie and enforce require_valid_user=true with PBKDF2-hashed admin credentials.
- Use the _replicator database with checkpointed filter queries and monitor _scheduler/jobs for repeated auth or timeout crashes.
