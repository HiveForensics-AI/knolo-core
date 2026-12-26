---
name: libsql-token-scoping-and-migrations
description: Secure Turso/libSQL deployments with short-lived scoped auth tokens, automated primary-only migrations, and Point-in-Time Recovery verification.
---
# Token Scoping & Schema Evolution

## Security & Migrations
- Issue least-privilege group/database tokens (`read-only` for analytics/reporting workers, short-lived rotated `read-write` tokens for API servers) instead of org-wide admin tokens.
- Run DDL schema migrations exclusively against the primary database URL from a single CI job with a migration lock table, never concurrently on every replica startup.
- Use expand-and-contract DDL changes (add nullable columns first, backfill, deploy code, drop obsolete columns later) so replicas mid-rollout stay schema-compatible.
