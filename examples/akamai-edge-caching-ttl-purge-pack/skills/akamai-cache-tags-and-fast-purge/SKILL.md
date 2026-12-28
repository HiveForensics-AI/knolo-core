---
name: akamai-cache-tags-and-fast-purge
description: Achieve 5-second global cache invalidations on Akamai without origin storms using Edge-Cache-Tag Fast Purge (invalidate) and clean cache keys.
---
# Akamai Cache-Tag Fast Purge & Cache Keys

## Caching Standards
- Emit comma-separated `Edge-Cache-Tag` headers from origins (`sku-123,cat-outerwear,home`) in `akamai` and trigger **Fast Purge by Cache Tag** using **`invalidate`** (forces conditional `If-Modified-Since`/`If-None-Match` 304 revalidation) rather than **`delete`** (forces full origin body re-downloads).
- Strip marketing query parameters (`utm_*`, `fbclid`, `gclid`) from the Akamai Cache Key (`Cache Key Query Parameters -> Exclude` or explicit `Include` allowlist) to keep offload ratios above 90%.
- Never leak internal `Edge-Cache-Tag` headers to end-user browsers—enable outgoing header stripping in Property Manager.
