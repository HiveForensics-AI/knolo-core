---
name: nextjs-caching-revalidation-leaks
description: Preventing cross-user response leaks in Data Cache/CDN and using explicit cache tags with targeted revalidation.
---

# Next.js Per-User Cache Isolation, revalidateTag & Dynamic Rendering

## Preventing Cross-Tenant Cache Leaks
- Never cache responses that depend on `cookies()`, `headers()`, or authenticated session context inside shared `unstable_cache` / CDN caches without explicitly keying by verified tenant/user scope or marking the fetch `cache: 'no-store'`.
- Prefer granular `revalidateTag('entity:id')` over sweeping `revalidatePath('/', 'layout')` invalidations that cause origin thundering herds.
