# Roo Code

Roo Code can launch the published Knolo MCP server over stdio. The example is [`examples/roo/mcp_settings.json`](../../examples/roo/mcp_settings.json). Knolo does not call a model and does not read an API key. The host owns the model.

Add the `mcpServers.knolo` entry to Roo Code's `mcp_settings.json`, or open **MCP Servers → Edit MCP Settings** in the extension:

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

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP config that points at a pinned local Knowledge Image. A missing or invalid config fails closed. `npx` and Node must be on the `PATH` Roo Code uses. `@knolo/mcp@0.2.5` is the npm release. The server does not listen on a port. There is no remote URL.

## Auto-approval

Roo Code can skip the confirmation prompt for a tool that is listed in `alwaysAllow`. The example lists only the four read-only tools, so an auto-approved call cannot change an image:

- `knolo_search` queries a mounted image and writes a `qr_` receipt before it returns hits.
- `knolo_get` reads one object by id.
- `knolo_verify` re-checks the image bytes, the state root and the policy root.
- `knolo_status` reports mounts, pins and the audit directory.

The server writes knowledge to an image only through the CLI (`knolo mount add`, `knolo receipt export`), never through a tool call. A mount without a `kar` block exposes exactly those four tools. A mount with a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify` and `knolo_cortex_verify`; keep those out of `alwaysAllow` so each call is confirmed.

Do not add an `env` block. The server reads no credential, and a committed placeholder secret is a leak. The smoke test rejects an entry that carries `env`.

## Verification

`knolo_verify` checks the image bytes, the state root and the policy root. A receipt is an integrity check. It does not mean a claim is proven. `SATISFIED` from `knolo_kar_evaluate` means the evidence requirements in the plan were met; it does not mean a claim is proven.

The server does not download images, write knowledge, or call a model. An unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

Continuous integration starts the workspace stdio server against a pinned fixture and lists the four core tools, then checks that `knolo_search` returns a receipt and that a missing config exits before a tool call. It does not install the Roo Code app. The smoke test also compares `alwaysAllow` with `tools/list`, so the example fails when the server adds a tool and the file is not updated.

Run it from the repository root:

```sh
npm run build --workspace @knolo/mcp
node examples/roo/smoke.mjs
```

Server configuration is documented in the [`@knolo/mcp` README](../../packages/mcp/README.md).
