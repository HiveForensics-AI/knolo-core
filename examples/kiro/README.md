# Kiro

MCP server config for [Kiro](https://kiro.dev). Knolo runs over stdio, needs no
API key, and is read-only; Kiro owns the model.

## Why Kiro is different: `autoApprove`

Kiro supports per-tool `autoApprove`. Because Knolo's read-only tools cannot
write knowledge, call a model, or set the caller/policy from tool arguments,
they are safe to pre-approve: the four read tools in `mcp.json` are auto-approved,
while any `kar`/`cortex` tools from a `kar` mount are left to user confirmation.
This is a host-specific safety improvement over the plain stdio configs.

## Configuration

Copy the `mcpServers.knolo` block from [`mcp.json`](mcp.json) into either:

- Workspace: `.kiro/settings/mcp.json` (applies only to the current workspace), or
- User: `~/.kiro/settings/mcp.json` (all workspaces).

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.5", "--config", "/absolute/knolo-mcp.json"],
      "disabled": false,
      "autoApprove": ["knolo_search", "knolo_get", "knolo_verify", "knolo_status"]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with an absolute path to a Knolo MCP config
pointing at a pinned local Knowledge Image. A missing or relative config path
fails closed; `npx` and Node 20+ must be on Kiro's PATH.

## Smoke test

```sh
node examples/kiro/smoke.mjs
```

The offline smoke test validates the Kiro-specific config (stdio command, pinned
version, absolute `--config`, and the read-only `autoApprove` allowlist), drives
the workspace `@knolo/mcp` server against the pinned `examples/glama` image,
checks `initialize`/`tools/list`/`knolo_status`/`knolo_search` + receipt writing,
and confirms both a missing and a relative config fail closed.

## License

Apache-2.0 (see the repository root LICENSE).
