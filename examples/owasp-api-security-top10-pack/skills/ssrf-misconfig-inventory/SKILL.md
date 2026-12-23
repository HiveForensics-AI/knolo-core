# SSRF, Misconfiguration, Inventory, and Unsafe Consumption (API7-API10)

## Server-Side Request Forgery (API7:2023)

- Whenever an API fetches a user-supplied URL (webhooks, avatar import, link preview, OIDC discovery), parse the URL strictly, allow only `https:` on port 443 unless explicitly configured, resolve DNS once, and verify every resolved IPv4/IPv6 address is outside loopback (`127.0.0.0/8`, `::1`), link-local/metadata (`169.254.0.0/16`, `fe80::/10`), RFC1918 private space, and carrier-grade NAT (`100.64.0.0/10`).
- Re-validate every HTTP redirect target or disable automatic redirects, and connect directly to the verified IP while setting the TLS SNI and `Host` header to defeat DNS rebinding.

## Security misconfiguration and inventory hygiene (API8, API9)

- Never combine `Access-Control-Allow-Credentials: true` with reflected `Origin` headers or wildcard origins; maintain an exact origin allowlist.
- Strip stack traces, SQL fragments, and internal dependency versions from `4xx`/`5xx` error responses in production.
- Retire deprecated `/v1` and `/beta` routes actively; shadow endpoints often lack newer auth middleware, schema checks, or rate limits.

## Unsafe consumption of third-party APIs (API10:2023)

- Treat responses from partner APIs and webhooks as untrusted input: validate schemas, bound response byte lengths, enforce strict TLS certificate verification, and parameterize any database queries or templates that store upstream data.
