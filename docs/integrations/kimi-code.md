# Kimi Code

Kimi Code CLI can launch the published Knolo MCP server over stdio. The
example is [`examples/kimi-code/mcp.json`](../../examples/kimi-code/mcp.json).
Knolo does not call a model and does not read an API key. The host owns the
model.

Add the `mcpServers.knolo` entry to `~/.kimi-code/mcp.json` (or
`$KIMI_CODE_HOME/mcp.json` when `KIMI_CODE_HOME` is set), or to
`.kimi-code/mcp.json` at the repository root:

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

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP
config that points at a pinned local Knowledge Image. A missing or relative
path fails closed. `npx` and Node 20+ must be on the `PATH` Kimi Code uses.
`@knolo/mcp@0.2.6` is the npm release. The server does not listen on a port.
There is no remote URL. A project-level entry with the same name overrides the
user-level entry; a project entry without connection fields can adjust only
`enabled`, `deferred`, `enabledTools`, or `disabledTools` (for example
`{ "enabled": false }`).

Kimi Code starts a local stdio server for entries with a `command`. Its docs
note that project-level `.kimi-code/mcp.json` commands run when a session
starts, so enable them only in trusted repositories. In headless runs such as
`kimi -p`, project-level servers stay disabled in untrusted workspaces unless
`KIMI_CODE_TRUST_WORKSPACE=1` is set.

MCP tools are named `mcp__<server>__<tool>`. With server name `knolo`:
`mcp__knolo__knolo_search`, `mcp__knolo__knolo_get`, `mcp__knolo__knolo_verify`,
and `mcp__knolo__knolo_status`; a `kar` block adds
`mcp__knolo__knolo_kar_evaluate`, `mcp__knolo__knolo_kar_verify`, and
`mcp__knolo__knolo_cortex_verify`. Tools load on demand by default; session
startup waits at most 2 seconds for initial tool discovery, and slower servers
keep connecting in the background.

Pins, policy, and the audit directory stay in the config file. Tool arguments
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
[`@knolo/mcp` README](../../packages/mcp/README.md). Kimi Code MCP
configuration is documented at
https://github.com/MoonshotAI/kimi-code/blob/main/docs/en/customization/mcp.md.
