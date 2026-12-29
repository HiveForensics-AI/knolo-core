# CSP source expressions

This note is an original summary of the source-list grammar in CSP Level 3 section 6.

## Keywords

| Value | Meaning |
| --- | --- |
| `'none'` | Nothing matches. Must be alone in the list. |
| `'self'` | The document's origin (scheme, host, port). |
| `'unsafe-inline'` | Inline scripts/styles and `javascript:` URLs. |
| `'unsafe-eval'` | `eval`, `new Function`, `setTimeout("code")`. |
| `'nonce-<base64>'` | Matches an element whose nonce attribute equals it. |
| `'sha256-<base64>'` | Matches an inline script whose hash equals it. |
| `'strict-dynamic'` | Trusts scripts loaded by already-trusted scripts. |
| `'unsafe-hashes'` | Allows hashes for event handlers and `javascript:`. |
| `'wasm-unsafe-eval'` | Allows WebAssembly compilation. |

## Host sources

```
https://cdn.example.com
https://*.example.com        (wildcard subdomain)
data:                        (scheme only)
*                            (any URL with a network scheme)
```

A host source without a scheme inherits the document's scheme (with an upgrade rule for
http/https). A path component is matched as a prefix, so `https://a.example/lib/` allows
`/lib/x.js` but not `/lib` itself.

## How matching resolves

For `script-src`, the browser checks sources in a specific order:

1. If `'strict-dynamic'` is present, host and scheme sources are ignored, and only
   nonces/hashes (plus dynamically created scripts) count.
2. If a nonce or hash matches, the script runs even if `'unsafe-inline'` is absent.
3. Inline script: allowed only by `'unsafe-inline'` (when no nonce/hash is present) or by
   a matching hash/nonce.
4. External script: allowed by a matching host/scheme source.

The presence of a nonce or hash **disables** `'unsafe-inline'` in that directive (in
browsers that implement it). This is why adding a nonce makes old inline handlers stop
working.

## Gotchas

- `'none'` with other sources is invalid; the browser logs and ignores the rest.
- `'self'` does not include `blob:` or `filesystem:`.
- `data:` in `script-src` is effectively `'unsafe-inline'` for scripts.
- A wildcard `*` does not match `data:`, `blob:`, or `filesystem:`.
