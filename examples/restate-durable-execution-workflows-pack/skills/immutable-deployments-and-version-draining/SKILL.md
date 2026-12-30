---
name: immutable-deployments-and-version-draining
description: Deploy Restate handler changes as immutable versioned endpoints so in-flight journals drain without replay mismatches.
---
# Immutable Deployment Revisions & Zero-Breakage Journal Draining

## Operational Guidance
- Never overwrite an active handler URL in place with incompatible journal step ordering; register each release as a new versioned deployment (`restate deployments register`) so Restate routes new invocations to v2 while draining in-flight v1 journals on v1.
- Pass explicit `idempotency-key` headers on ingress calls (`POST /Service/handler`) and configure bounded `journal_retention` so client retries after gateway timeouts return the cached result without duplicating side effects.
