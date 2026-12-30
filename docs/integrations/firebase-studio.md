# Firebase Studio (Project IDX)

Firebase Studio (Project IDX) can launch the published Knolo MCP server over
stdio. The example is
[`examples/firebase-studio/.idx/mcp.json`](../../examples/firebase-studio/.idx/mcp.json).
Knolo does not call a model and does not read an API key. Firebase Studio owns
the model.

Add the `mcpServers.knolo` entry to `.idx/mcp.json` at your workspace root (or
create it via `Firebase Studio: Add MCP Server` in the Command Palette or
**Customize Tools** -> **Add MCP server** in interactive chat):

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

Replace `/absolute/knolo-mcp.json` with the absolute workspace path of a Knolo
MCP config pointing at pinned local Knowledge Images. Every mount `path`,
`policyPath`, and `auditDir` in that config must be an absolute path inside the
workspace filesystem. A missing or relative path fails closed. Ensure Node 20+
and `npx` are available on the workspace `PATH` (for example via `.idx/dev.nix`).
`@knolo/mcp@0.2.7` is the npm release. The server uses stdio only: it does not
listen on a port and has no SSE or Streamable HTTP URL.

## Security and verification boundaries

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins,
policy, and the audit directory stay in the config file. Tool arguments cannot
set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. Each hit carries an `imageId`, `objectId`, `stateRoot`, and `receiptId`
(`qr_...`). Use `knolo receipt export`, `knolo receipt verify`, and
`knolo receipt cite` to produce a `knolo-verified-answer-v1` citation object
offline (see [Portable receipt bundle](../guides/receipt-bundle.md) and
[Verified answer](../guides/verified-answer.md)).

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root. The
server does not download images, write knowledge, or call a model. An
unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

## Offline smoke test

From a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
node examples/firebase-studio/smoke.mjs
```

Live Firebase Studio cloud activation was not run in this offline environment;
the smoke test validates `.idx/mcp.json` and exercises `@knolo/mcp` over stdio
with pinned local packs. Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). Additional example notes
are in [`examples/firebase-studio/README.md`](../../examples/firebase-studio/README.md).
