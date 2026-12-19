---
name: audience-binding
description: Bind bearer tokens and tool tickets to a concrete audience so they cannot be replayed against another MCP server.
---

# audience-binding

Bearer tokens and short-lived tool tickets that omit an audience claim are
portable credentials. An attacker who steals one can present it to a
different MCP server that trusts the same issuer and obtain a confused
deputy there.

## Symptom

A host issues `tool_ticket = sign({ sub: agent-7, scope: read:repo })` with
no `aud` field. The ticket is valid for fifteen minutes. A malicious MCP
server in the same agent session echoes the ticket back, then replays it
against the production gateway. The production gateway accepts the ticket
because the signature and scope check pass.

## Rule

Every delegated credential that a gateway accepts must carry:

- `aud` — exact gateway identity (for example `mcp://knolo-gateway/prod`).
- `iss` — the ticket issuer the gateway trusts.
- `exp` — a short lifetime (minutes, not hours) for interactive agent use.
- `jti` — a unique id the gateway records until expiry to block replay.

Reject tickets whose `aud` does not match this gateway's configured
identity, even when the signature verifies. Prefer asymmetric signatures
so the gateway never holds the issuing key.

## Verify

Unit-test three cases against the ticket verifier:

1. Matching `aud` → allow.
2. Foreign `aud` with a valid signature → deny with `audience_mismatch`.
3. Replayed `jti` inside the TTL window → deny with `ticket_replayed`.

Keep the deny reasons stable so host policies can alert on them.
