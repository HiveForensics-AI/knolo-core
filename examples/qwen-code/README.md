# Qwen Code

MCP server config for [Qwen Code](https://github.com/QwenLM/qwen-code).
The server runs locally over stdio and does not call a model or read an API
key. The host owns the model.

## Configuration

Qwen Code reads user MCP servers from `~/.qwen/settings.json` and project
servers from `.qwen/settings.json` at the repository root. The sample is
[`settings.json`](settings.json):

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.7", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

Or register the same server with the Qwen Code CLI:

```bash
qwen mcp add knolo npx -- -y @knolo/mcp@0.2.7 --config /absolute/knolo-mcp.json
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` Qwen Code uses. The
server does not listen on a port and has no remote URL.

## Extensions install status

This repository already ships [`gemini-extension.json`](../../gemini-extension.json)
(pinned to `@knolo/mcp@0.2.7`, reading `KNOLO_MCP_CONFIG`) and the Claude
plugin manifest under `plugins/knolo/.claude-plugin/plugin.json`. Qwen Code's
extensions documentation notes support for Gemini CLI extensions and Claude
Code Marketplace plugins via `/extensions install`.

Live `qwen /extensions install` was not executed against a Qwen Code CLI binary
in this offline environment, so `settings.json` / `qwen mcp add` above is the
verified supported route in this example.

## Receipts and citations

`knolo_search` writes an `openclaw-knolo-query-v1` receipt (`qr_...`) per
searched mount before returning hits. To export, verify, and emit a
`knolo-verified-answer-v1` citation object offline:

```bash
npx -y @knolo/cli@6.2.14 receipt export <receipt-id> --config /absolute/knolo-mcp.json --out ./bundle.json
npx -y @knolo/cli@6.2.14 receipt verify ./bundle.json --pack /absolute/knowledge.v5
npx -y @knolo/cli@6.2.14 receipt cite ./bundle.json --pack /absolute/knowledge.v5
```

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the pinned image bytes, the state root, and the policy root.
An unwritable `auditDir` returns `AUDIT_UNAVAILABLE` and no hits.

## Smoke test

From the repository root, after building `@knolo/core`, `@knolo/tools`, and
`@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
node examples/qwen-code/smoke.mjs
```

`smoke.mjs` validates `settings.json` and `gemini-extension.json`, mounts two
pinned V5 Knowledge Images ([`examples/glama`](../glama/README.md) and a
temporary billing fixture), drives `@knolo/mcp` over stdio through
`initialize`, `tools/list`, `knolo_status`, `knolo_verify`, `knolo_search`,
and `knolo_get`, confirms per-pack `qr_` receipts match hits, runs offline
`knolo receipt export`/`verify`/`cite` (`knolo-verified-answer-v1`), and
confirms missing configs, tampered pins, and unwritable `auditDir` fail closed.
It does not call `npx`, `qwen`, a model, or the network.

## Related

- [Qwen Code integration](../../docs/integrations/qwen-code.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md)
- [Portable receipt bundle guide](../../docs/guides/receipt-bundle.md)
- [Verified answer guide](../../docs/guides/verified-answer.md)

---

## License

Apache-2.0
