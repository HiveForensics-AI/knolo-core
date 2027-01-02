# Positron (Posit Assistant)

Positron can launch the published Knolo MCP server over stdio through Posit
Assistant. The example is
[`examples/positron/settings.json`](../../examples/positron/settings.json).
Knolo does not call a model and does not read an API key. The host owns the
model.

Add the `mcpServers.knolo` entry to `~/.posit/assistant/settings.json` (global;
`%USERPROFILE%\.posit\assistant\settings.json` on Windows) or
`.posit/assistant/settings.json` (project root):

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

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP
config pointing at a pinned local Knowledge Image. Posit Assistant uses
`type: "local"` with an argv array in `command` (no separate `args` field). A
missing or relative path fails closed. `npx` and Node 20+ must be on the `PATH`
Positron uses. `@knolo/mcp@0.2.7` is the npm release. The server does not
listen on a port. There is no remote URL.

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
node examples/positron/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). Additional example notes
(including optional Posit Assistant `mcp` allowlist settings) are in
[`examples/positron/README.md`](../../examples/positron/README.md).
