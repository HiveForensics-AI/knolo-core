# Jupyter AI

Jupyter AI (v3+ / Jupyternaut in JupyterLab) can launch the published Knolo MCP
server over stdio. The example is
[`examples/jupyter-ai/mcp_settings.json`](../../examples/jupyter-ai/mcp_settings.json).
Knolo does not call a model and does not read an API key. Jupyter AI owns the
model and notebook execution.

Add the `mcpServers.knolo` entry to `~/.jupyter/mcp_settings.json` (or
workspace `.jupyter/mcp_settings.json`; Windows:
`%USERPROFILE%\.jupyter\mcp_settings.json`):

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

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` JupyterLab uses.
`@knolo/mcp@0.2.7` is the npm release. The server does not listen on a port.
There is no remote URL.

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
node examples/jupyter-ai/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). Additional example notes
are in [`examples/jupyter-ai/README.md`](../../examples/jupyter-ai/README.md).
Jupyter AI documentation is at https://jupyter-ai.readthedocs.io/.
