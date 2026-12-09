# HTTP caching (RFC 9111) — validation and revalidation

When a stored response is stale, a cache can revalidate it with a conditional
request. `ETag` drives `If-None-Match`; `Last-Modified` drives
`If-Modified-Since`. A `304 Not Modified` refreshes the stored response
without a body. `must-revalidate` forbids serving stale; `no-cache` allows
storage but requires revalidation before each reuse; `no-store` forbids
storing the response at all.
