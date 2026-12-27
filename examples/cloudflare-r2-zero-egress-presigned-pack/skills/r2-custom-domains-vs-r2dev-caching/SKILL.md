---
name: r2-custom-domains-vs-r2dev-caching
description: Serve public Cloudflare R2 assets reliably at scale using Custom Domains with Cloudflare CDN caching while keeping private buckets off r2.dev.
---
# Public CDN Delivery vs Private Access

## Serving Standards
- Never use the development `*.r2.dev` subdomain in production (it is rate-limited and lacks full WAF/Cache Rules); attach a **Custom Domain** (`cdn.example.com`) with immutable `Cache-Control` headers so repeated reads serve from Cloudflare's edge cache without even counting as R2 Class B operations.
- Keep private customer documents in a **separate private bucket** (no Custom Domain, `r2.dev` disabled) accessed exclusively via short-lived presigned `GET` URLs or an authenticating Cloudflare Worker.
- Use bucket-scoped R2 API tokens (`Object Read & Write` limited to a single bucket) instead of account-wide admin tokens.
