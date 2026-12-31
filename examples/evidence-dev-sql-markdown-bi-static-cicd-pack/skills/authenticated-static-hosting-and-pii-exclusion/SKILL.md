---
name: authenticated-static-hosting-and-pii-exclusion
description: Serve internal Evidence.dev static sites behind Cloudflare Access / OAuth2 Proxy and exclude PII from Parquet assets.
---
# Zero-Trust Static Hosting & Static Parquet PII Exclusion

## Operational Guidance
- Remember that Evidence embeds source Parquet files inside the built static site bundle: never select raw PII (emails, tokens, phone numbers) into source queries, and host internal BI builds behind OIDC/Cloudflare Access/Tailscale auth.
- Enable immutable cache headers on hashed static assets while setting short/no-cache headers on HTML entrypoints and Parquet manifests.
