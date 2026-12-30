# Firebase Studio (Project IDX)

MCP server config for [Firebase Studio](https://firebase.google.com/docs/studio/set-up-gemini#mcp)
(Project IDX). The server runs locally over stdio inside the workspace and does
not call a model or read an API key. Firebase Studio owns the model.

## Configuration

Firebase Studio reads workspace MCP server definitions from `.idx/mcp.json` at
the repository root. The sample is [`.idx/mcp.json`](.idx/mcp.json):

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

You can create or edit `.idx/mcp.json` directly, run
`Firebase Studio: Add MCP Server` from the Command Palette, or open
**Customize Tools** -> **Add MCP server** / **Edit Config** in the interactive
chat panel.

Replace `/absolute/knolo-mcp.json` with the absolute workspace path to your
Knolo MCP config pointing at pinned local Knowledge Images. Every path inside
`knolo-mcp.json` (`path`, `policyPath`, `auditDir`) must also be an absolute
path inside the workspace filesystem. A missing or relative path fails closed.
Node 20+ and `npx` must be on the `PATH` configured for your workspace (for
example, `pkgs.nodejs_20` or `pkgs.nodejs_22` in `.idx/dev.nix`).

`@knolo/mcp@0.2.7` uses stdio transport only. It does not listen on a port and
has no SSE or Streamable HTTP URL.

## Offline verification scope

Live cloud workspace activation inside Firebase Studio was not executed in this
offline environment. The smoke test below validates `.idx/mcp.json` and drives
the workspace `@knolo/mcp` stdio server directly against pinned Knowledge
Images.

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
node examples/firebase-studio/smoke.mjs
```

`smoke.mjs` validates `.idx/mcp.json`, mounts two pinned V5 Knowledge Images
([`examples/glama`](../glama/README.md) and a temporary workspace fixture),
drives `@knolo/mcp` over stdio through `initialize`, `tools/list`,
`knolo_status`, `knolo_verify`, `knolo_search`, and `knolo_get`, confirms
per-pack `qr_` receipts match hits and on-disk audit records, runs offline
`knolo receipt export`/`verify`/`cite` (`knolo-verified-answer-v1`), confirms
tampered bundles and mismatched packs fail closed, and confirms missing
configs, tampered pins, and unwritable `auditDir` fail closed. It does not call
`npx`, Firebase Studio, a model, or the network.

## Related

- [Firebase Studio integration](../../docs/integrations/firebase-studio.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md)
- [Portable receipt bundle guide](../../docs/guides/receipt-bundle.md)
- [Verified answer guide](../../docs/guides/verified-answer.md)

---

## License

Apache-2.0
