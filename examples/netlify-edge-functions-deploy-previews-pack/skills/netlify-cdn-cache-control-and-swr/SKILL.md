---
name: netlify-cdn-cache-control-and-swr
description: Maximize CDN offload while keeping browsers fresh on Netlify using separate Netlify-CDN-Cache-Control headers, Durable Caching, and Netlify-Cache-Tag purges.
---
# Netlify CDN Caching & Atomic Deploys

## Edge Caching Rules
- Separate edge caching from browser caching in `netlify` by returning `Cache-Control: public, max-age=0, must-revalidate` for browsers alongside `Netlify-CDN-Cache-Control: public, max-age=3600, stale-while-revalidate=60, durable` so content updates propagate instantaneously on purge/deploy without stale browser caches.
- Tag SSR/API responses with `Netlify-Cache-Tag` (`product-123,catalog`) for surgical on-demand invalidation via `purgeCache({ tags })` when CMS entries publish.
- Keep `netlify.toml` redirects and headers versioned in Git and rely on Netlify's immutable **Atomic Deploys** for instant one-click rollback if a release regresses.
