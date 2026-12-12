# HTTP caching (RFC 9111) — validation and revalidation

When a stored response is stale, a cache can revalidate it with a conditional
request. `ETag` drives `If-None-Match`; `Last-Modified` drives
`If-Modified-Since`. A `304 Not Modified` carries no response body. Among
stored responses eligible for this request, a strong validator on the 304
updates the headers of every response that shares a strong validator with
it. If none match, the cache must leave all stored responses unchanged.
With only weak validators, it updates the most recent matching response.
With no validator on the 304, it updates a response only if there is exactly
one eligible stored response and that response also lacks a validator.
See [RFC 9111 §4.3.4](https://www.rfc-editor.org/rfc/rfc9111.html#section-4.3.4).

For unqualified response directives, `must-revalidate` requires successful
validation before stale reuse, `no-cache` requires validation before each
reuse, and `no-store` forbids storing the response.

Without a validator, a cache can forward an unconditional request to the
origin. A disconnected cache, or one with explicit permission to serve
stale content, may reuse a stale response only if no applicable directive
forbids it. For example, a disconnected cache with a stale response marked
`must-revalidate` returns an error instead of serving that response.
See [RFC 9111 §4.2.4](https://www.rfc-editor.org/rfc/rfc9111.html#section-4.2.4)
and [§5.2.2.2](https://www.rfc-editor.org/rfc/rfc9111.html#section-5.2.2.2).
