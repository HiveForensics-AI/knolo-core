# Devin

MCP server settings for [Devin](https://docs.devin.ai/work-with-devin/mcp). The
server runs over stdio and does not need an API key.

Devin manages MCP servers on the **Customize -> MCPs** tab, at a personal,
organization, or enterprise scope. The older **Settings -> Connections -> MCP
servers** page redirects there. Add a server for yourself with **+ -> New MCP**
on that tab; no admin is needed. Adding one for the whole organization requires
the **Manage MCP Servers** permission.

Devin supports three transport types for custom servers: STDIO, SSE, and HTTP.
This example uses STDIO, which Devin describes as best for local CLI-based
servers such as `npx`, `uvx`, and Docker. You fill in a web form, not JSON:
Server Name, an optional Short Description, the transport, and then
Command (required), Arguments, and Environment Variables.

## Values to enter

For a personal server, on **Customize -> MCPs -> + -> New MCP**:

| Form field | Value |
| --- | --- |
| Server Name | `knolo` |
| Short Description | Search, read, and verify a pinned Knolo Knowledge Image |
| Transport | STDIO |
| Command | `npx` |
| Arguments | `-y @knolo/mcp@0.2.6 --config /absolute/knolo-mcp.json` (one argument per line) |
| Environment Variables | none for this example |

[`mcp.json`](mcp.json) records the same values as JSON for reference. In
practice, you fill these in through the web form; you do not need to write or
paste JSON.

Replace `/absolute/knolo-mcp.json` with the absolute path of your Knolo MCP
config, in the environment Devin runs the server in, pointing at a pinned local
Knowledge Image. A missing or relative path fails closed. The server does not
read an API key and does not listen on a port.

STDIO servers cannot be tested from the form: Devin disables **Test tools** for
them and asks you to click **Use MCP** and exercise the tools inside a session.
Before adding the server, verify the command runs on your own machine, as
Devin's own guidance suggests, and that `npx` and Node 20+ are available where
the server runs.

Keep secrets out of the arguments. Devin's form supports referencing saved
secrets from Environment Variables; this example passes none, because the
Knolo config path is the only input.

## Tool use

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt to the audit
directory before it returns hits. The server writes receipts only to
`auditDir`; it never writes to stdout, which is the JSON-RPC channel Devin
requires to stay clean.

A receipt is an integrity check. It does not mean a claim is proven.

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/devin/smoke.mjs
```

`smoke.mjs` validates the recorded form values in `mcp.json`, mounts the pinned
demo image in [`examples/glama`](../glama/README.md) with a temporary
`knolo-mcp.json`, runs `initialize`, `tools/list`, `knolo_status`, and
`knolo_search` over stdio, confirms a `qr_` receipt file is written to
`auditDir`, and confirms that a missing config fails closed. It does not call
`npx`, Devin, or the network.

## Related

- [Devin integration](../../docs/integrations/devin.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details
- Devin MCP documentation: https://docs.devin.ai/work-with-devin/mcp

---

## License

Apache-2.0
