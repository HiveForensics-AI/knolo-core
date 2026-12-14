---
name: resource-indicators-and-audience
description: Enforce RFC 8707 Resource Indicators, strict aud validation, and token passthrough prevention on MCP servers.
---

# RFC 8707 Resource Indicators and Audience Validation

## Required Invariants

1. MCP clients MUST include the canonical `resource` parameter (RFC 8707, e.g. `https://mcp.example.com`) in both authorization and token requests so the authorization server mints a token scoped strictly to that MCP server.
2. Every MCP resource server MUST reject bearer tokens whose `aud` claim does not explicitly match its own canonical resource URI. Accepting tokens issued for a different API or broad wildcard audience enables confused-deputy replay across downstream services.
3. MCP servers MUST NOT forward an inbound user access token verbatim to an upstream third-party API (`token passthrough`). If downstream calls are required, exchange or mint a separate audience-bound token dedicated to the downstream resource.
4. Serve RFC 9728 Protected Resource Metadata at `/.well-known/oauth-protected-resource` advertising the exact `resource` identifier and trusted `authorization_servers` list.

## Audit Checklist

- Reject tokens with missing `aud`, empty `aud`, or `aud` containing an unrelated API identifier.
- Reject `alg: "none"` and symmetric/asymmetric algorithm confusion by pinning allowed JWS algorithms (`RS256`, `ES256`, `EdDSA`) per issuer JWKS.
- Enforce `exp`, `nbf`, and bounded clock skew (<= 60 seconds) on every request, including streaming SSE and Streamable HTTP reconnects.
- Return `HTTP 401` with `WWW-Authenticate: Bearer resource_metadata="https://..."` so clients discover the authorization server without hardcoded URLs.
