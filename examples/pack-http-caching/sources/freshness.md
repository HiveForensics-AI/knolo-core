# HTTP caching (RFC 9111) — freshness lifetime

A stored response is fresh while its age is less than its freshness
lifetime. `Cache-Control: max-age=N` sets the lifetime to N seconds. When
`max-age` is absent, a heuristic lifetime may be derived from the `Date`
and `Last-Modified` headers, typically a fraction of their difference; a
response with no explicit freshness information and no validator should not
be reused when it is stale.
