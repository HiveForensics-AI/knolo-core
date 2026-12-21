# Qoder

Qoder IDE and Qoder CLI can launch the published Knolo MCP server over
stdio. The example is
[`examples/qoder/settings.json`](../../examples/qoder/settings.json).
Knolo does not call a model and does not read an API key. The host owns
the model.

Merge the `mcpServers.knolo` entry into `~/.qoder/settings.json` for a
user-level server, or into `<project>/.qoder/settings.json` /
`<project>/.mcp.json` for a project-level server that Qoder asks you to
approve before first use:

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

From Qoder CLI, `qoder mcp add knolo -- npx -y @knolo/mcp@0.2.5 --config
/absolute/knolo-mcp.json` registers the same stdio server, and
`qoder mcp list` shows it. Replace `/absolute/knolo-mcp.json` with the
absolute path of a Knolo MCP config that points at a pinned local
Knowledge Image. A missing or relative path fails closed. `npx` and
Node 20+ must be on the `PATH` Qoder uses. `@knolo/mcp@0.2.5` is the npm
release. The server does not listen on a port. There is no remote URL,
so `url`, `headers`, and `oauth` do not belong in this entry. `timeout`
is Qoder's per-tool-call limit in milliseconds (minimum 1000). MCP tools
run in Qoder Agent mode, and Qoder confirms tool calls through its
permission settings unless you allow them there.

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also
exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and
`knolo_cortex_verify`. If you use Qoder's `includeTools` allowlist,
include the KAR tools or they stay hidden. Pins, policy, and the audit
directory stay in the config file. Tool arguments cannot set the
caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it
returns hits. Each hit carries an object id and the image state root.

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy
root.

The server does not download images, write knowledge, or call a model.
An unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

To run the offline smoke test from a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/qoder/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). Qoder configuration
scopes and fields are documented in the
[Qoder MCP reference](https://docs.qoder.com/cli/mcp-reference).
