# Deploying CSP without losing its value

This note is an original summary of the deployment guidance and known bypasses for CSP.

## Start with report-only

Send `Content-Security-Policy-Report-Only` first and collect violation reports at a
`report-to` endpoint. This finds the sources you forgot without breaking the page.
A report-only policy blocks nothing, so it is not protection during that phase.

## Baseline policy

```
default-src 'none';
script-src 'nonce-<random>' 'strict-dynamic';
style-src 'nonce-<random>';
img-src 'self' data:;
connect-src 'self';
font-src 'self';
base-uri 'none';
form-action 'self';
frame-ancestors 'none';
object-src 'none';
```

`base-uri` and `form-action` have no `default-src` fallback; leave them out and a
`<base>` injection can retarget relative scripts.

## Nonce rules

- Generate a fresh, unpredictable nonce per response. A static nonce is as good as
  `'unsafe-inline'`.
- The nonce attribute must be unguessable and not reconstructable from the HTML
  (exclude it from caches).
- `'strict-dynamic'` with a nonce lets trusted scripts load more scripts, which is the
  modern pattern for bundlers.
- Do not reflect a nonce from a request parameter.

## Common bypasses

- **JSONP endpoints**: a whitelisted host that echoes a callback executes attacker script.
- **AngularJS / template libraries** with user-controlled templates can run code even
  under a strict CSP.
- **DOM clobbering**: injected HTML can shadow globals a script reads.
- **`base-uri` missing**: an injected `<base>` changes where relative scripts load from.
- **Dangling markup**: an unfinished tag can exfiltrate following content.
- **`script-src` with a host wildcard**: an open redirect or user-content host on that
  domain defeats the policy.

## Reporting

Violation reports are attacker-influenced: an attacker can flood the endpoint by
injecting many blocked resources. Rate-limit, validate, and never trust the reported URL.
