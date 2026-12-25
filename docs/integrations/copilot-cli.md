# GitHub Copilot CLI

GitHub Copilot CLI can launch the published Knolo MCP server over stdio. The
example is
[`examples/copilot-cli/mcp-config.json`](../../examples/copilot-cli/mcp-config.json).
Knolo does not call a model and does not read an API key. The host owns the
model.

Add the entry with one command:

```bash
copilot mcp add knolo \
  --tools knolo_search,knolo_get,knolo_verify,knolo_status \
  -- npx -y @knolo/mcp@0.2.6 --config /absolute/knolo-mcp.json
```

or put it into `~/.copilot/mcp-config.json` (on Windows:
`%USERPROFILE%\.copilot\mcp-config.json`):

```json
{
  "mcpServers": {
    "knolo": {
      "type": "local",
      "command": "npx",
      "args": [
        "-y",
        "@knolo/mcp@0.2.6",
        "--config",
        "/absolute/knolo-mcp.json"
      ],
      "tools": ["knolo_search", "knolo_get", "knolo_verify", "knolo_status"]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP
config that points at a pinned local Knowledge Image. `npx` and Node 20+ must
be on the `PATH` Copilot uses. `@knolo/mcp@0.2.6` is the npm release. The
server does not listen on a port. There is no remote URL.

To share the entry with a team, put it into `.mcp.json` or `.github/mcp.json`
of the repository. Copilot loads these files only from a folder that the user
trusts. The path in `--config` is absolute, so it has to be the same on every
computer.

An interactive session asks before the first call. A run with `-p` cannot ask,
so it needs `--allow-tool knolo`. Without it the call is denied and Copilot
answers without the image.

A missing config, a relative path, or a wrong pin stops the server. Copilot
prints `MCP servers: 1 failed (knolo)` and goes on without the tools. The
reason is in `~/.copilot/logs`. Check that an answer names a `qr_` receipt
before you use it as evidence.

Copilot CLI can use a local model. With `COPILOT_OFFLINE=true` it makes no
network call of its own, and the Knolo server makes none either. The question,
the model, the image, and the receipts then stay on one computer. The
[example](../../examples/copilot-cli/README.md#without-a-network) has the
settings for Ollama.

The server without a `kar` block has the four tools above. A mount with a `kar`
block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and
`knolo_cortex_verify`. Add their names to `tools` to use them. Pins, policy,
and the audit directory stay in the config file. Tool arguments cannot set the
caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. Each hit carries an object id and the image state root. An unwritable
audit directory returns `AUDIT_UNAVAILABLE` and no hits.

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root.

To run the smoke test from a `knolo-core` checkout, also with the real CLI and
without an account, see the
[example](../../examples/copilot-cli/README.md#smoke-test). Server
configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). MCP servers in Copilot CLI
are documented at
https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-mcp-servers.
