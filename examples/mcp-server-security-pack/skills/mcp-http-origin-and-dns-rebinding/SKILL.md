# MCP HTTP Origin, Host, and DNS Rebinding Hardening

## Hazard

MCP servers exposed over Streamable HTTP or Server-Sent Events (SSE) on `localhost` are reachable from any malicious web page open in the user's browser if the server fails to validate `Origin` and `Host` headers. A DNS rebinding attack resolves an attacker-controlled domain to `127.0.0.1`, allowing cross-origin JavaScript to invoke local MCP tools, read private files, or trigger side effects without user interaction.

## Checklist

1. Bind local-only MCP HTTP servers strictly to loopback (`127.0.0.1` or `::1`), never to wildcard interfaces (`0.0.0.0` or `::`), unless remote exposure with TLS and strong authentication is explicitly configured.
2. Enforce strict `Origin` header validation on every HTTP request: reject missing or non-allowlisted origins for browser-initiated requests, and never configure `Access-Control-Allow-Origin: *` on authenticated or local-control endpoints.
3. Validate the `Host` header against an exact loopback allowlist (`localhost`, `127.0.0.1`, `[::1]` with the expected port) to stop DNS rebinding attacks where `Host: attacker.example` resolves to `127.0.0.1`.
4. Require a per-session cryptographically random bearer token (`crypto.randomBytes(32)`) checked with constant-time comparison (`crypto.timingSafeEqual`) on every request, including SSE stream establishment and `POST` message endpoints.
5. Apply strict request body size limits, JSON parse depth caps, and per-client concurrency/rate limits before dispatching any tool handler.
