---
name: scope-minimization-and-consent
description: Enforce least-privilege OAuth scopes, step-up consent, and read-only default boundaries for agent tool calls.
---

# Scope Minimization and Step-Up Consent

## Required Invariants

1. Request the minimum set of scopes needed for the active task (for example `mcp:read` rather than `mcp:admin` or wildcard `*`).
2. Enforce scope checks server-side on every individual MCP tool invocation (`tools/call`), not only at initial session handshake. A client granted read scopes MUST receive `HTTP 403` with `error="insufficient_scope"` when invoking a write or delete tool.
3. Separate read, write, and privileged administrative scopes so sensitive operations (payments, permission grants, credential rotation, bulk deletion) trigger explicit step-up re-authorization with short token lifetimes (<= 5 minutes).
4. Display concrete, human-readable resource names and scope effects on the consent screen so users cannot be tricked by vague client names or dynamically registered lookalike clients.

## Audit Checklist

- Verify every MCP tool registers its required scopes in a declarative policy table and fails closed when a tool lacks an explicit scope mapping.
- Confirm consent screens resist clickjacking (`frame-ancestors 'none'`, `X-Frame-Options: DENY`) and require an authenticated user session.
- Reject refresh token scope escalation: a refresh request MUST NEVER grant scopes wider than the original user-approved grant.
- Keep session cookies `HttpOnly`, `Secure`, and `SameSite=Lax` (or `Strict`) on the authorization server.
