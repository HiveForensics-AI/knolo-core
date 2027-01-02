---
name: varnish-hit-for-miss-and-cookie-stripping
description: Prevent request serialization stalls and cache fragmentation in Varnish by using hit-for-miss and stripping tracking cookies.
---
# Hit-For-Miss Anti-Serialization & Cache Key Hygiene

## Cache Hit-Ratio Engineering
- Mark uncacheable responses (`Set-Cookie`, `Cache-Control: private`) with `set beresp.uncacheable = true; set beresp.ttl = 120s;` (Hit-For-Miss) so concurrent requests do not serialize one-by-one behind a waiting list.
- Strip analytics and marketing cookies (`_ga`, `utm_*`, `fbclid`) in `vcl_recv` before hashing, preserving only session cookies on authenticated routes.
- Normalize `Accept-Encoding` to `gzip`/`br` and reject raw `Vary: User-Agent` headers that explode cache object count.
