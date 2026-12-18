# Roo Code

MCP server config for [Roo Code](https://roocode.com). The server runs over
stdio and does not need an API key. Roo owns the model; Knolo only reads a
pinned local Knowledge Image.

## Configuration

Roo Code reads MCP server definitions from its MCP settings file:

- VS Code extension: **MCP Servers → Edit MCP Settings**, which opens
  `mcp_settings.json` in the Roo Code settings directory.
- On macOS and Linux: `~/.config/Code/User/globalStorage/rooveterinaryinc.roo-cline/settings/mcp_settings.json`.
- On Windows: `%APPDATA%\Code\User\globalStorage\rooveterinaryinc.roo-cline\settings\mcp_settings.json`.

The sample is [`mcp_settings.json`](mcp_settings.json):

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": [
        "-y",
        "@knolo/mcp@0.2.5",
        "--config",
        "/absolute/knolo-mcp.json"
      ],
      "alwaysAllow": [
        "knolo_search",
        "knolo_get",
        "knolo_verify",
        "knolo_status"
      ],
      "disabled": false
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path to a Knolo MCP
config that points at a pinned local Knowledge Image. A missing or relative
path fails closed. `npx` and Node 20+ must be on the `PATH` Roo Code uses.
The server does not listen on a port and has no remote URL.

## Why `alwaysAllow` is limited to four tools

Roo Code can auto-approve a tool call, which skips the confirmation prompt.
`alwaysAllow` therefore names only the read-only tools:

| Tool           | What it does                                          |
| -------------- | ----------------------------------------------------- |
| `knolo_search` | Query a mounted image. Writes a receipt.              |
| `knolo_get`    | Read one object by id.                                |
| `knolo_verify` | Re-check the image bytes, state root and policy root. |
| `knolo_status` | Report mounts, pins and the audit directory.          |

None of them writes knowledge, downloads an image, or calls a model, so
auto-approving them cannot mutate the image. If your config adds a `kar`
block, the server also exposes `knolo_kar_evaluate`, `knolo_kar_verify` and
`knolo_cortex_verify`; leave those out of `alwaysAllow` and confirm them per
call. The smoke test compares `alwaysAllow` with `tools/list`, so the example
fails when the server adds a tool and this file is not updated.

Do not add an `env` block. The server needs no credential, and a placeholder
secret in a committed config is a leak waiting to happen. The smoke test
rejects an entry that carries `env`.

## Smoke test

From the repository root, after building `@knolo/mcp`:

```sh
npm run build --workspace @knolo/mcp
node examples/roo/smoke.mjs
```

The smoke test parses `mcp_settings.json`, checks the shape and the absolute
`--config` path, rejects `env`, asserts that `alwaysAllow` matches the
read-only tool list, starts the workspace stdio server against the
`examples/glama` image, and confirms:

- `initialize` reports the `knolo` server,
- `tools/list` exposes the four read-only tools,
- `knolo_status` succeeds,
- `knolo_search` returns a `qr_` receipt and writes it under `auditDir`,
- a missing config exits non-zero before serving.

It needs no network, no API key and no model.

## Receipts

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root and the policy root.

## Related

- [Roo Code integration](../../docs/integrations/roo.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details
- [`examples/windsurf`](../windsurf) for the same pattern in another VS Code
  family host

---

## License

Apache-2.0
