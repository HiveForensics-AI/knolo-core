---
name: websec-cookies-cors-csrf
description: Using __Host- prefixed HttpOnly/Secure/SameSite cookies, exact CORS origin allowlists, and Fetch Metadata CSRF checks.
---

# Hardened Session Cookies (__Host-), Strict CORS & CSRF Protection

## Session & Cross-Origin Safety
- Issue session cookies with the `__Host-` prefix (`Secure; HttpOnly; SameSite=Lax; Path=/` with no `Domain` attribute) and rotate session IDs on login and privilege changes.
- Never reflect arbitrary `Origin` headers into `Access-Control-Allow-Origin` when `Access-Control-Allow-Credentials: true`, and verify `Sec-Fetch-Site` / anti-CSRF tokens on state-changing endpoints.
