---
name: cloudfront-cache-key-and-origin-shield
description: Maximize CloudFront cache hit ratios by excluding tracking query params and unnecessary cookies from Cache Policies and enabling Origin Shield.
---
# Cache Key Hygiene & Origin Shielding

## Hit-Ratio Optimization
- Separate **Cache Policies** (what enters the cache key) from **Origin Request Policies** (what forwards to the backend on miss) so forwarding `User-Agent` or `CloudFront-Viewer-Country` for logging does not fragment the cache key.
- Allowlist only exact meaningful query strings (`v`, `locale`, `page`) and exclude marketing parameters (`utm_*`, `fbclid`, `gclid`) plus analytics cookies.
- Enable **Origin Shield** in the region closest to your primary origin to collapse regional edge-cache misses into a single shielded fetch.
