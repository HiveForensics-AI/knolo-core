---
name: on-demand-isr-tags-and-cache-control
description: Avoid cache stampedes and tenant leaks with scoped ISR revalidateTag keys and explicit CDN-Cache-Control headers.
---
# On-Demand ISR Tags, Cache-Control Boundaries & Purging Hygiene

## Safe Edge Caching
- Scope `revalidateTag` keys to narrow entity IDs (`product:123`) rather than broad global tags that trigger full-site rebuild thundering herds.
- Never emit `s-maxage` on routes that read session cookies or `Authorization` headers; explicitly send `Cache-Control: private, no-store` on authenticated responses.
