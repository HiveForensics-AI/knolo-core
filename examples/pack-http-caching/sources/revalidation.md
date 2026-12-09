# HTTP caching (RFC 9111) — validation and revalidation

When a stored response is stale, a cache can revalidate it with a conditional
request. `ETag` drives `If-None-Match`; `Last-Modified` drives
`If-Modified-Since`. A `304 Not Modified` refreshes the stored response
without a body. `must-revalidate` forbids serving stale; `no-cache` allows
storage but requires revalidation before each reuse; `no-store` forbids
storing the response at all.

Without a validator, a cache can forward an unconditional request to the
origin. A disconnected cache, or one with explicit permission to serve
stale content, may reuse a stale response only if no applicable directive
forbids it. For example, a disconnected cache with a stale response marked
`must-revalidate` returns an error instead of serving that response.
See [RFC 9111 §4.2.4](https://www.rfc-editor.org/rfc/rfc9111.html#section-4.2.4)
and [§5.2.2.2](https://www.rfc-editor.org/rfc/rfc9111.html#section-5.2.2.2).
