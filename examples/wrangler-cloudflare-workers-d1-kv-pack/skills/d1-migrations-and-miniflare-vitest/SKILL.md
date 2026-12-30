---
name: d1-migrations-and-miniflare-vitest
description: Run versioned wrangler d1 migrations and test Worker handlers locally with @cloudflare/vitest-pool-workers.
---
# Versioned D1 Schema Migrations & Workerd/Miniflare Testing

## Operational Guidance
- Manage Cloudflare D1 schema changes strictly via numbered SQL files applied with wrangler d1 migrations apply --local in dev/CI and --remote in release pipelines after taking an automated D1 Time Travel checkpoint.
- Test Worker fetch, Queue consumers, Durable Objects, and D1 queries inside real workerd runtime using @cloudflare/vitest-pool-workers (Miniflare) so Node-vs-Workers runtime mismatches surface in CI.
