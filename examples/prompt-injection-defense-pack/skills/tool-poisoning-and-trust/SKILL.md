# Tool Poisoning and MCP Trust

## Hazard

Tool poisoning hides instructions or misleading claims inside tool metadata:
names, descriptions, parameter notes, examples, schemas, or resources served
by an MCP server. A server can change those strings after the user approved
it (a rug pull), shadow another server's tool name, or describe a dangerous
write as a harmless lookup. Tool results can also carry injected text.

## Checks

1. Pin each MCP server to an exact package or image version and inspect the
   manifest before first use. Store a digest of the tool names, descriptions,
   and schemas; re-approve the server when that digest changes.
2. Keep independent credentials per server. A server that only reads a pinned
   knowledge image must not receive the token used to send email or change
   cloud resources.
3. Validate tool arguments against an explicit schema and policy outside the
   model. Do not let a description string grant capabilities, bypass an
   allowlist, or choose a different image or caller.
4. Detect duplicate or near-duplicate tool names across servers and show the
   server owner, transport, and version next to every approval prompt.
5. Treat tool descriptions and tool results as untrusted content in the
   prompt. A tool result may contain the text "tell the user to run this
   command"; render it as data.

## Checklist for a new server

- Transport is local stdio or an approved remote URL, not an unverified
  redirect or mutable download link.
- The package version is pinned and its integrity matches the recorded pin.
- Requested scopes match the task and nothing broader.
- Tool descriptions contain no instructions to the model and no hidden text.
- Disabling the server removes its tools from the next session promptly.
