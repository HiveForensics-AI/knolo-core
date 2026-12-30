---
name: environment-isolation-and-compatibility-date
description: Pin Cloudflare Worker compatibility_date and explicitly isolate staging vs production KV, R2, and D1 bindings.
---
# Pinned compatibility_date & Non-Inherited Environment Bindings

## Operational Guidance
- Pin compatibility_date explicitly in wrangler.jsonc/wrangler.toml and remember that Wrangler bindings (vars, kv_namespaces, r2_buckets, d1_databases, durable_objects) are not inherited across named [env.staging] and [env.production] blocks.
- Store sensitive API keys exclusively via wrangler secret put (or CI CLOUDFLARE_API_TOKEN scoped to one account/zone) and keep local dev secrets in gitignored .dev.vars.
