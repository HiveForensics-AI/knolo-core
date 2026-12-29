# TLS, Upstream Verification, and Response Header Hygiene

Encrypting ingress without verifying upstream TLS or leaking server internals weakens transport guarantees across internal networks.

## Ingress and upstream TLS verification

- Restrict ingress to `ssl_protocols TLSv1.2 TLSv1.3;`, disable TLS compression and session tickets unless rotating ticket keys (`ssl_session_tickets off;`), and prefer strong AEAD suites.
- When proxying to `https://` backends, NEVER skip certificate verification: enable `proxy_ssl_verify on;`, `proxy_ssl_trusted_certificate /etc/nginx/upstream-ca.pem;`, `proxy_ssl_verify_depth 2;`, and `proxy_ssl_server_name on;` (plus `proxy_ssl_name` if the upstream SNI differs from the upstream block name).

## Response header inheritance and hardening

- Remember NGINX's `add_header` inheritance trap: adding ANY `add_header` directive inside a `location` block silently drops ALL `add_header` directives from the parent `server` or `http` block! Include a shared `security-headers.conf` snippet or declare security headers consistently with `always` (so `4xx`/`5xx` error responses also carry `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy`).
- Set `server_tokens off;` to stop advertising exact NGINX version numbers in headers and default error pages, and hide backend framework banners via `proxy_hide_header X-Powered-By;`.
