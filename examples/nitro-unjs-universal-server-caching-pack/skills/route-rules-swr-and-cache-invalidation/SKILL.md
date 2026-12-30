---
name: route-rules-swr-and-cache-invalidation
description: Configure Nitro routeRules swr/isr caching and defineCachedEventHandler with explicit cache keys and TTLs.
---
# Nitro routeRules SWR Caching & Tenant-Safe Cache Keys

## Operational Guidance
- Use Nitro routeRules (swr, isr, headers, cors) declaratively for public read-heavy APIs, and always include explicit tenant/locale/version components in defineCachedEventHandler getKey functions so personalized responses never cache across users.
- Set conservative maxAge and staleMaxAge bounds alongside explicit Cache-Control private/no-store headers on authenticated endpoints so upstream CDNs never cache user-specific JSON.
