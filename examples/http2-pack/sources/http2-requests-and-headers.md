# HTTP/2 requests and header semantics

This note is an original summary of the HTTP/2 message exchange and the header rules
in RFC 9113 section 8.

## Pseudo-header fields

A request header block starts with the request pseudo-headers:

```
:method: GET
:scheme: https
:authority: example.com
:path: /index.html?q=1
```

For `CONNECT`, `:method` and `:authority` are required and `:scheme`/`:path` are
omitted. For `OPTIONS *`, `:path` is `*`.

A response uses `:status` only. Pseudo-headers must appear before regular headers,
must not be repeated, and only the four request ones (or `:status`) are defined.

## Header rules

- Field names are lowercase on the wire. An uppercase name is a malformed request.
- `connection`, `keep-alive`, `proxy-connection`, `transfer-encoding`, and `upgrade`
  are forbidden in HTTP/2 (except `TE: trailers`).
- A header field value must not contain CR, LF, or NUL.
- Cookie fields may be split; a receiver combines them per RFC 6265 rules.

## Message body

`HEADERS` with `END_HEADERS` and, if there is no body, `END_STREAM` completes a
request. `DATA` frames carry the body and the final one sets `END_STREAM`.
`content-length` must match the sum of the data payloads.

## Priorities and push

The priority scheme in RFC 9113 is deprecated and ignored by many servers. Server
push is deprecated because of caching and security problems; a client can disable
it with `SETTINGS_ENABLE_PUSH: 0`.

## h2c

HTTP/2 without TLS can start with an `HTTP2-Settings` header in an HTTP/1.1 upgrade,
or directly with prior knowledge. Most of the internet uses ALPN over TLS
(`h2`), and h2c has its own smuggling risks.
