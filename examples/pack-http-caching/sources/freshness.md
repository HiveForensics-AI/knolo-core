# HTTP caching (RFC 9111) — freshness lifetime

A stored response is fresh while its current age is less than its freshness
lifetime. A shared cache checks `s-maxage` first. Otherwise the cache uses
`max-age`, then `Expires` minus `Date` (or receipt time if `Date` is absent).
For example, `Cache-Control: max-age=60, s-maxage=300` gives a private cache
60 seconds and a shared cache 300 seconds. At age 60 the private copy is stale.

Only in the absence of explicit expiration can an eligible response receive
a heuristic lifetime. When `Last-Modified` is available, a cache might use a
fraction of the time since modification. See [RFC 9111 §§4.2.1–4.2.2](https://www.rfc-editor.org/rfc/rfc9111.html#section-4.2.1).
