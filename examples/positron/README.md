# Positron (Posit Assistant)

MCP server config for [Positron](https://positron.posit.co) (Posit Assistant).
The server runs locally over stdio and does not call a model or read an API
key. The host owns the model.

## Configuration

Posit Assistant reads user MCP servers from `~/.posit/assistant/settings.json`
(Windows: `%USERPROFILE%\.posit\assistant\settings.json`) and project
servers from `.posit/assistant/settings.json` at the workspace root. The sample
is [`settings.json`](settings.json):

```json
{
  "$schema": "https://assistant.posit.co/schemas/settings.schema.json",
  "mcpServers": {
    "knolo": {
      "type": "local",
      "command": [
        "npx",
        "-y",
        "@knolo/mcp@0.2.7",
        "--config",
        "/absolute/knolo-mcp.json"
      ],
      "enabled": true
    }
  }
}
```

Posit Assistant's `mcpServers` schema uses `type: "local"` with an argv array
in `command` (not a separate `args` property) and rejects unknown properties on
server entries. Omit `"$schema"` in a project `.posit/assistant/settings.json`
if you add project-only keys outside the global schema.

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` Positron uses. The
server does not listen on a port and has no remote URL.

This configures Posit Assistant as an MCP client invoking `@knolo/mcp@0.2.7`
over stdio. It is separate from Positron's own built-in MCP server that exposes
IDE R/Python sessions to external coding agents.

## Optional allowlist admission policy

If your team restricts local MCP subprocesses with Posit Assistant's `mcp`
admission policy, admit Knolo by exact command or server name in
`~/.posit/assistant/settings.json`:

```json
{
  "mcp": {
    "access": "allowlist",
    "allow": [
      {
        "serverCommand": [
          "npx",
          "-y",
          "@knolo/mcp@0.2.7",
          "--config",
          "/absolute/knolo-mcp.json"
        ]
      }
    ]
  }
}
```

## Tools, receipts, and citations

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt (`qr_...`) per
searched mount before returning hits. To export, verify, and emit a
`knolo-verified-answer-v1` citation object offline:

```bash
npx -y @knolo/cli@6.2.14 receipt export <receipt-id> --config /absolute/knolo-mcp.json --out ./bundle.json
npx -y @knolo/cli@6.2.14 receipt verify ./bundle.json --pack /absolute/knowledge.v5
npx -y @knolo/cli@6.2.14 receipt cite ./bundle.json --pack /absolute/knowledge.v5
```

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the pinned image bytes, the state root, and the policy
root. An unwritable `auditDir` returns `AUDIT_UNAVAILABLE` and no hits.

## Smoke test

From the repository root, after building `@knolo/core`, `@knolo/tools`, and
`@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
node examples/positron/smoke.mjs
```

`smoke.mjs` parses and validates `settings.json` against the Posit Assistant
`mcpServers` local stdio shape, translates the parsed `command` argv array to
the local workspace `@knolo/mcp` binary, mounts two pinned V5 Knowledge Images
([`examples/glama`](../glama/README.md) and a temporary data-science fixture),
drives `@knolo/mcp` over stdio through `initialize`, `tools/list`,
`knolo_status`, `knolo_verify`, `knolo_search`, and `knolo_get`, confirms
per-pack `qr_` receipts match hits, runs offline `knolo receipt export`,
`verify`, and `cite` (`knolo-verified-answer-v1`), and confirms missing
configs, relative `--config` paths, tampered pins, and unwritable `auditDir`
fail closed. Live Positron / Posit Assistant desktop UI was not executed in
this offline test; the smoke test does not call `npx`, Positron, a model, or
the network.

## Related

- [Positron integration](../../docs/integrations/positron.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md)
- [Portable receipt bundle guide](../../docs/guides/receipt-bundle.md)
- [Verified answer guide](../../docs/guides/verified-answer.md)

---

## License

Apache-2.0
