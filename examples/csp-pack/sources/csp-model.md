# The Content-Security-Policy model (CSP Level 3)

CSP is a browser mechanism that restricts what a document may load and execute. A
server sends one or more policies, and the browser enforces the intersection. This
note is an original summary of the W3C CSP Level 3 model.

## Delivery

- Response header: `Content-Security-Policy: <policy>`
- Report-only: `Content-Security-Policy-Report-Only: <policy>` (reports, blocks nothing)
- `<meta http-equiv="Content-Security-Policy" content="...">` (a subset; no
  `report-uri`, and it applies only to content after it)

Multiple headers, or a header plus a meta policy, are each enforced separately: a
request must satisfy **every** policy. A common mistake is to send a strict policy and
a permissive one, expecting the strict one to win.

## Policy syntax

A policy is a semicolon-separated list of directives:

```
default-src 'self'; img-src https://cdn.example; script-src 'nonce-r4nd0m' 'strict-dynamic'; object-src 'none'; base-uri 'none'
```

Each directive has a name and a source list. `default-src` is the fallback for fetch
directives that are absent.

## Directive families

- **Fetch**: `script-src`, `style-src`, `img-src`, `font-src`, `connect-src`,
  `media-src`, `worker-src`, `frame-src`, `object-src`, `manifest-src`.
- **Document**: `base-uri`, `sandbox`, `form-action`, `frame-ancestors`.
- **Navigation**: `navigate-to` (not widely implemented).
- **Reporting**: `report-uri`, `report-to`.

`frame-ancestors` is ignored in a meta tag, and `sandbox` has no fallback to
`default-src`.

## Enforcement model

The browser checks each fetch against the directive for its destination, falling back
to `default-src`. A blocked load is not an error page: it silently fails, which is why
violation reports matter for debugging.
