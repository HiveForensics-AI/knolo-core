# Qoder

MCP server config for [Qoder](https://qoder.com) IDE and Qoder CLI. The
server runs over stdio and does not need an API key. Knolo does not call a
model; Qoder owns the model.

## Configuration

Qoder reads MCP servers from the `mcpServers` field of `settings.json`.
User-level servers live in `~/.qoder/settings.json` and are available to
every project. Project-level servers live in `<project>/.qoder/settings.json`
or `<project>/.mcp.json` and require approval in Qoder before first use.
The sample is [`settings.json`](settings.json):

```json
{
  "mcpServers": {
    "knolo": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.5", "--config", "/absolute/knolo-mcp.json"],
      "timeout": 30000,
      "description": "Read-only search over a pinned local Knolo Knowledge Image"
    }
  }
}
```

Merge the `mcpServers.knolo` entry into your existing `settings.json`
instead of replacing the file, so other servers and settings stay intact.
In the IDE you can also open **Qoder Settings -> MCP -> My Servers -> Add**
and paste the same entry. From Qoder CLI, the equivalent registration is:

```bash
qoder mcp add knolo -- npx -y @knolo/mcp@0.2.5 --config /absolute/knolo-mcp.json
qoder mcp list
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative
path fails closed. `npx` and Node 20+ must be on the `PATH` Qoder uses.
The server does not listen on a port and has no remote URL, so do not set
`url`, `headers`, or `oauth` for this entry. `timeout` is Qoder's per-call
limit in milliseconds (minimum 1000); raise it if a large image makes
`knolo_verify` slow on your machine. MCP tools are only available in
Qoder Agent mode, and Qoder asks for confirmation before a tool call
unless you allow it in Qoder's permission settings. Leave `trust` and
`alwaysAllow` unset unless you have reviewed the pinned image and policy
yourself.

## Smoke test

From the repository root, after building `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/qoder/smoke.mjs
```

`smoke.mjs` validates `settings.json` (explicit `stdio` type, pinned
`@knolo/mcp@0.2.5`, timeout of at least 1000 ms, no remote `url`, absolute
`--config` path), mounts the pinned demo image in
[`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`,
runs `initialize`, `tools/list`, `knolo_status`, `knolo_verify`, and
`knolo_search` over stdio, confirms a `qr_` receipt file is written to
`auditDir`, and confirms that a missing config fails closed. It does not
call `npx`, does not launch Qoder, and does not contact the network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. If
you restrict the entry with Qoder's `includeTools`, list the KAR tools
too or they stay hidden. Pins, policy, and the audit directory stay in
the Knolo config file; tool arguments cannot set the caller, the image,
or the policy.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [Qoder integration](../../docs/integrations/qoder.md)
- [Qoder MCP reference](https://docs.qoder.com/cli/mcp-reference) for
  configuration scopes and fields
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0
