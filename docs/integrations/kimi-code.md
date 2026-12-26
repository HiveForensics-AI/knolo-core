# Kimi Code

Kimi Code CLI can launch the published Knolo MCP server over stdio. The
example is [`examples/kimi-code/mcp.json`](../../examples/kimi-code/mcp.json).
Knolo does not call a model and does not read an API key. The host owns the
model.

Copy the sample to `~/.kimi-code/mcp.json` (user level, or
`$KIMI_CODE_HOME/mcp.json` when `KIMI_CODE_HOME` is set) or to
`.kimi-code/mcp.json` at a repository root (project level), or add the
server interactively with `/mcp-config` in the TUI:

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.6", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

When both levels define the same server name, the project entry wins.
Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP
config that points at a pinned local Knowledge Image. A missing or relative
path fails closed. `npx` and Node 20+ must be on the `PATH` Kimi Code uses.
`@knolo/mcp@0.2.6` is the npm release. The server does not listen on a port.
There is no remote URL and no `env` secret to set. Run `/mcp` in the TUI to
check the connection status.

Project-level servers in an untrusted folder appear in Kimi Code's
workspace trust prompt. Review the launch command before trusting the
folder, because trusting it enables the project's MCP servers.

Tools are named `mcp__knolo__<tool>`, for example `mcp__knolo__knolo_search`.
A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins,
policy, and the audit directory stay in the config file. Tool arguments
cannot set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. Each hit carries an object id and the image state root.

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root.

The server does not download images, write knowledge, or call a model. An
unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

To run the offline smoke test from a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/kimi-code/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md).
