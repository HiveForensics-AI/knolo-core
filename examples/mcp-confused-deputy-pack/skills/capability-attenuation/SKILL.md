---
name: capability-attenuation
description: Attenuate delegated MCP tool capabilities so downstream agents receive strictly weaker grants.
---

# capability-attenuation

Delegation without attenuation expands authority. When an agent hands a
tool capability to a sub-agent, the child must receive a **strict subset**
of the parent's grant. Otherwise a low-trust sub-agent becomes a confused
deputy with the parent's full power.

## Symptom

Parent agent holds `{ tools: [search, get, verify], paths: [/docs/**] }`.
It spawns a research sub-agent and forwards the entire grant. The
sub-agent, influenced by untrusted web text, calls `get` on
`/docs/../.env`. Path normalization was the parent's responsibility; the
child never re-checks. The secret is returned.

## Rule

Implement attenuation at the capability boundary:

1. **Intersect** requested tools with the parent's tool set.
2. **Narrow** path and URL allow-lists (never widen; reject `..`,
   symlinks that escape, and scheme changes).
3. **Re-bind audience** so the child ticket's `aud` names the child
   session, not the parent.
4. **Shorten `exp`** relative to the parent ticket.

Refuse to mint a child capability that equals or exceeds the parent on any
axis. Log the attenuation diff so audits can show what was removed.

## Verify

Property-test attenuation with random parent grants and child requests.
Assert: every allowed child grant is a subset; every escaping path or
extra tool is rejected; child `aud` ≠ parent `aud`; child `exp` ≤ parent
`exp`.
