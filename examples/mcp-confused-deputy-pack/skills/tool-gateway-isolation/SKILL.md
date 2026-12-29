---
name: tool-gateway-isolation
description: Isolate MCP tool principals so one mounted pack or plugin cannot call another plugin's privileged tools.
---

# tool-gateway-isolation

Multi-plugin MCP hosts often register every tool into one flat namespace.
Without principal isolation, a low-trust pack can invoke a high-trust tool
by guessing its name, turning the host into a confused deputy across plugin
boundaries.

## Symptom

Plugin A exposes `fs.write` under the operator profile. Plugin B is a
read-only knowledge pack. The agent, steered by content retrieved from B,
emits a `tools/call` for `fs.write`. The host dispatches by tool name
only. Plugin A's writer runs with operator credentials and overwrites a
config file.

## Rule

Give every registered tool a **principal tag** at registration time, and
require the calling session to hold a matching grant:

- Map `session.principal → allowedToolPrincipals`.
- On `tools/call`, resolve the tool, read its principal tag, and deny when
  the session grant does not include that tag.
- Do not fall back to "tool exists ⇒ callable." Name lookup is not
  authorization.

When mounting a Knolo Knowledge Image over MCP, keep the mount principal
(for example `box:reader`) distinct from any host-side write tools. The
read-only pack must never inherit write grants from sibling plugins.

## Verify

Integration-test a host with two plugins. Session grant lists only
`pack-reader`. Calling the writer tool must return
`principal_not_authorized` and must not create or mutate files. Calling
the reader tool must succeed. Assert both outcomes in CI.
