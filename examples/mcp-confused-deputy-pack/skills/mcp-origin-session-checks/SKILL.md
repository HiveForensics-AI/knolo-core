---
name: mcp-origin-session-checks
description: Bind MCP stdio and HTTP sessions to an origin and session id so tool calls cannot be spliced across agents.
---

# mcp-origin-session-checks

MCP transports that multiplex many agents onto one gateway need origin and
session binding. Without them, a tool call from agent A can be spliced
into agent B's stream, and the gateway executes it under B's grants.

## Symptom

A shared HTTP MCP endpoint authenticates with a single long-lived API key.
Agent A's `tools/call` JSON-RPC body is captured on the network and replayed
with agent B's connection. The gateway sees a valid key and runs the call
under whatever principal the current connection mapped, which may be B or
the key's default. Either way, the deputy acts on the wrong session.

## Rule

For every accepted tool call require:

- **Origin check** — HTTP: match `Origin`/`Host` allow-list; stdio: accept
  only the local peer that opened the pipe (no inherited FDs from untrusted
  parents).
- **Session binding** — each initialize handshake mints a `sessionId`; every
  subsequent `tools/call` must carry that id (header or RPC extension) and
  map to the principal established at initialize.
- **Call nonce** — reject duplicate JSON-RPC `id` values inside one session
  within the replay window.

Knolo's local-first MCP mount already pins a Knowledge Image by digest.
Keep that pin immutable for the session lifetime so a spliced call cannot
silently retarget a different image.

## Verify

Automated transport tests:

1. Replay a captured `tools/call` on a fresh session → deny.
2. Swap `sessionId` between two live sessions → deny.
3. Stdio client that is not the opening peer → connection refused.

Ship the deny reasons in the smoke log so reviewers can grep them.
