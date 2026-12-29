---
name: confused-deputy-basics
description: Spot and stop confused-deputy attacks when an MCP gateway calls tools for an agent.
---

# confused-deputy-basics

A confused deputy is a privileged component that is tricked into using its
own authority on behalf of a less-trusted caller. In an MCP tool gateway the
deputy is usually the host process that holds API keys, filesystem mounts,
or cloud credentials while the agent only supplies natural-language intent.

## Symptom

An agent asks the gateway to "summarize the latest invoice." The gateway's
`read_file` tool is bound to the operator's home directory. The model
embeds a path such as `~/.aws/credentials` in the tool argument. The
gateway happily opens the file because the OS check only sees the gateway's
UID, not the agent's intent. The operator's secret leaves the host inside a
tool result.

## Rule

Separate three identities on every tool call:

1. **Principal** — who initiated the request (agent session, user, service).
2. **Deputy** — the gateway process that holds ambient credentials.
3. **Audience** — the resource the tool is allowed to touch for that principal.

Never let the deputy's ambient authority stand in for the principal's
scoped grant. Pass an explicit capability (path allow-list, OAuth token with
audience, signed tool ticket) into the tool invocation, and refuse the call
when that capability is missing or mismatched.

## Verify

For each tool in the gateway, write one negative test where the principal
asks for a resource outside its grant while the deputy itself could access
that resource. The call must fail closed with a stable error code such as
`principal_not_authorized`, not with an OS permission error that leaks
path existence.
