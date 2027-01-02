# MCP tool troubleshooting

When tools can be listed, the transport works. Stop changing paths and versions, and look at the call.

There are two failure channels. A JSON-RPC error means the request was not handled. A result marked `isError` means the tool answered and reported a failure. Log both.

`@knolo/mcp` exposes four read-only tools on a basic mount: `knolo_search`, `knolo_get`, `knolo_verify` and `knolo_status`. Start with `knolo_status`; it takes no arguments and shows which images the caller can see.

## Missing tool: Tool not found, -32602

`Tool <name> not found` with code -32602 means the connection works and the name is wrong. Call `tools/list` and compare exact names.

- Hosts often show prefixed names, such as `server__tool`. The server only knows the bare name.
- Some tools exist only with certain configuration. `knolo_kar_evaluate` appears only when a mount has a `kar` block.
- Some hosts cache the tool list. Restart the host after changing the server.
- If the list is empty, check that the host started the server you edited and not another entry with a similar name.

Lab: `tool-unknown`, `knolo-tool-unknown`

## Invalid arguments: Input validation error

A message that starts with `Input validation error` names the tool, the field and the expected type. The TypeScript SDK server returns it as a tool result with `isError`, not as an exception.

For the Knolo tools:

- `knolo_search` needs `query`. `limit` and `imageIds` are optional.
- `knolo_get` needs `imageId`, `objectId` and `stateRoot`. Copy all three from a search hit.
- `knolo_verify` accepts an optional `imageId`.
- `knolo_status` takes no arguments.

Numbers sent as strings are a frequent cause when a model writes the arguments. Validate before the call, and return the message to the model so it can correct itself.

Lab: `tool-invalid-arguments`, `knolo-arguments-invalid`

## knolo_search returns no hits

An empty list is an answer, not a fault. The query matched nothing.

Search matches whole words. It is not semantic, so a synonym or a partial word does not match. Common words are dropped, and so are unquoted terms shorter than three characters.

Try fewer words, use the exact error text, quote a phrase, or join alternatives with `OR`. The `match` field says whether all terms matched, some did, or none.

Do not lower the bar by answering without a source. Say that the pack has no matching passage.

## knolo_get and knolo_verify problems

`knolo_get` reads one object at the state root that search returned. If the image was replaced in between, the call fails with `STATE_ROOT_MISMATCH`. Search again; do not mix hits from two states.

Long passages stop at the server's excerpt limit. When the returned `end` is smaller than expected, call again with `start` set to that `end`.

`knolo_verify` checks the mounted image against its pins. It does not check whether an answer used the image correctly, and it does not replace `knolo receipt verify`.

## ACCESS_DENIED responses

There are two separate gates.

The agent gate: `agentId` must appear in the mount's `agents` list. When no mount lists it, the server exits at startup and the client sees only `Connection closed`.

The policy gate: the mount's `principal` must be allowed by the policy committed in the image. When it is not, the server starts and `knolo_search` returns `ACCESS_DENIED`.

A tool argument cannot change either identity. Fix the configuration, or ask the publisher for an image whose policy includes your principal. Editing the policy file does not help: it must match the root stored in the image.

Lab: `knolo-agent-not-listed`, `knolo-principal-denied`

## AUDIT_UNAVAILABLE: the audit directory cannot be written

A search must record a receipt before it returns hits. If `auditDir` cannot be written, the search returns `AUDIT_UNAVAILABLE` and no hits, although the image is fine.

Check that the path is absolute, that it is a directory and not a file, that the user running the client may write there, and that the disk is not full. In a container, check that the directory is a writable volume.

Do not work around it by reading the image another way. Results without a receipt cannot be verified later.

Lab: `knolo-audit-unavailable`
