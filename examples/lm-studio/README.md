# LM Studio

MCP server config for [LM Studio](https://lmstudio.ai) (v0.3.17+).
The server runs locally over stdio and does not call a model or read an API
key. LM Studio owns local model execution.

## Configuration

LM Studio reads MCP server definitions from `~/.lmstudio/mcp.json` on macOS and
Linux, or `%USERPROFILE%\.lmstudio\mcp.json` on Windows. You can also edit the
file in the app from the **Program** tab in the right sidebar via **Install ->
Edit mcp.json**. The sample is [`mcp.json`](mcp.json):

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

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` LM Studio uses. The
server does not listen on a port and has no remote URL.

When a local model invokes a Knolo tool, LM Studio prompts for tool call
confirmation by default (configurable in **App Settings -> Tools &
Integrations**).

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
node examples/lm-studio/smoke.mjs
```

`smoke.mjs` parses and validates `mcp.json` against LM Studio's `mcpServers`
stdio shape, translates the parsed `command` and `args` to the local workspace
`@knolo/mcp` binary, mounts two pinned V5 Knowledge Images
([`examples/glama`](../glama/README.md) and a temporary local-inference
fixture), drives `@knolo/mcp` over stdio through `initialize`, `tools/list`,
`knolo_status`, `knolo_verify`, `knolo_search`, and `knolo_get`, confirms
per-pack `qr_` receipts match hits, runs offline `knolo receipt export`,
`verify`, and `cite` (`knolo-verified-answer-v1`), and confirms missing
configs, relative `--config` paths, tampered pins, and unwritable `auditDir`
fail closed. Live LM Studio desktop UI was not executed in this offline test;
the smoke test does not call `npx`, LM Studio, a model, or the network.

## Related

- [LM Studio integration](../../docs/integrations/lm-studio.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md)
- [Portable receipt bundle guide](../../docs/guides/receipt-bundle.md)
- [Verified answer guide](../../docs/guides/verified-answer.md)

---

## License

Apache-2.0
