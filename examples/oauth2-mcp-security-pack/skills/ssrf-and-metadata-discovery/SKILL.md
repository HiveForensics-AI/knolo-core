---
name: ssrf-and-metadata-discovery
description: Prevent SSRF, DNS rebinding, and redirect bypasses during OAuth metadata discovery and Dynamic Client Registration (DCR).
---

# SSRF-Safe OAuth Metadata Discovery and DCR

## Required Invariants

1. Validate every URL parsed from `WWW-Authenticate`, `/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`, and JWKS `jwks_uri` before issuing outbound HTTP requests.
2. Require `https:` for all remote authorization server endpoints. Permit `http:` strictly for explicit localhost loopback (`127.0.0.1`, `[::1]`) in local development when explicitly opted in.
3. Resolve DNS first and block private, loopback, link-local, carrier-grade NAT, and cloud metadata IP ranges (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `100.64.0.0/10`, `127.0.0.0/8`, `::1`, `fc00::/7`, `fe80::/10`) before opening the socket.
4. Disable automatic HTTP redirects (`redirect: "manual"`) and re-run scheme, host, and resolved-IP checks on every `Location` hop (max 3 hops) to stop open-redirect SSRF pivots into `169.254.169.254`.

## Audit Checklist

- Cap metadata and JWKS response body size (for example 256 KiB) and enforce strict connect and read timeouts (<= 5 seconds).
- Pin the resolved IP address or re-validate on socket connect so DNS rebinding between lookup and connect cannot reach internal services.
- For Dynamic Client Registration (RFC 7591), validate `redirect_uris`, `logo_uri`, and `jwks_uri` with the exact same SSRF blocklist and reject `javascript:` or `data:` schemes.
- Never fetch arbitrary URLs supplied inside untrusted MCP tool descriptions or model-generated prompts.
