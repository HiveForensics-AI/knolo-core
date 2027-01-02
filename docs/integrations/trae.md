# Trae IDE

Trae IDE can launch the published Knolo MCP server over stdio. The example is
[`examples/trae/mcp.json`](../../examples/trae/mcp.json). Knolo does not call a
model and does not read an API key. The host owns the model.

Add the `mcpServers.knolo` entry to `.trae/mcp.json` at the workspace root and
enable **Project MCP** in **Settings > MCP**, or paste the same entry into
Trae's global MCP JSON configuration:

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

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP config
pointing at one or more pinned local Knowledge Images. A missing or relative
path fails closed. `npx` and Node 20+ must be on the `PATH` Trae uses (on
Windows, if `npx` cannot be spawned directly, use `"command": "cmd"` with
`"/c", "npx", ...` or invoke `node` directly). `@knolo/mcp@0.2.7` is the pinned
npm release. The server does not listen on a port, and there is no remote URL.

## Tools and verification boundaries

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins,
policy, and the audit directory stay in the config file. Tool arguments cannot
set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. Each hit carries an `imageId`, `objectId`, `stateRoot`, and `receiptId`
(`qr_...`). Use `knolo receipt export`, `knolo receipt verify`, and
`knolo receipt cite` (`@knolo/cli@6.2.14`) to produce a
`knolo-verified-answer-v1` citation object offline (see
[Portable receipt bundle](../guides/receipt-bundle.md) and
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
node examples/trae/smoke.mjs
```

Live Trae IDE desktop UI execution was not tested in this offline build
environment; `examples/trae/smoke.mjs` validates the `.trae/mcp.json` schema
and drives the workspace `@knolo/mcp` stdio server end to end.

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). Additional example notes
are in [`examples/trae/README.md`](../../examples/trae/README.md).
