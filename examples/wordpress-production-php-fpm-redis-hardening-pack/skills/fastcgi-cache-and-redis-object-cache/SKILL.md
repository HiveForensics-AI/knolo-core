---
name: fastcgi-cache-and-redis-object-cache
description: Absorb traffic spikes smoothly without leaking logged-in WooCommerce or wp-admin sessions.
---
# Nginx FastCGI Page Cache & Redis Object Cache

## Operational Guidance
- Bypass Nginx fastcgi_cache whenever wordpress_logged_in_, comment_author_, or woocommerce_items_in_cart cookies are present and purge selectively on post publish.
- Pair PHP-FPM OPcache with a persistent Redis object-cache drop-in on a dedicated Redis DB with maxmemory-policy allkeys-lru.
