# Cherry Studio

Cherry Studio can launch the published Knolo MCP server over stdio. The example
is [`examples/cherry-studio/mcp-servers.json`](../../examples/cherry-studio/mcp-servers.json)
with an MCPB manifest template in
[`examples/cherry-studio/mcpb-manifest.json`](../../examples/cherry-studio/mcpb-manifest.json).
Knolo does not call a model and does not read an API key. Cherry Studio owns
the model and Agent bindings.

## Import from JSON

Open **Settings -> MCP Servers -> + Add -> Import from JSON** and paste:

```json
{
  "mcpServers": {
    "knolo": {
      "isActive": true,
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.7", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP config
pointing at a pinned local Knowledge Image. A missing or relative path fails
closed. `npx` and Node 20+ must be on the `PATH` Cherry Studio uses.
`@knolo/mcp@0.2.7` is the npm release. The server does not listen on a port and
has no remote URL. After saving and activating the server, enable `knolo` in
the target Agent's MCP settings.

## MCPB manifest and marketplace submission

Cherry Studio also imports MCPB (`.mcpb`) bundles.
[`examples/cherry-studio/mcpb-manifest.json`](../../examples/cherry-studio/mcpb-manifest.json)
declares the required non-sensitive `knolo_mcp_config` file path, passes it to
`@knolo/mcp@0.2.7` via `--config` and `KNOLO_MCP_CONFIG`, and pins `version` to
`0.2.7` (verified against `packages/mcp/package.json` in `smoke.mjs`). A
missing or relative `KNOLO_MCP_CONFIG` fails closed the same way as the
`--config` flag.

Submitting any packaged `.mcpb` bundle or listing copy to Cherry Studio's
marketplace is a manual step for a human maintainer.

## Tools and verification

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins,
policy, and the audit directory stay in the config file. Tool arguments cannot
set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. Each hit carries an object id and the image state root.

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root.

The server does not download images, write knowledge, or call a model. An
unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits. A tampered
`sha256`, tampered `stateRoot`, or modified image file fails closed with
`IMAGE_INVALID`.

## Offline smoke test

To run the offline smoke test from a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node --test examples/cherry-studio/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). Cherry Studio MCP
documentation is at https://github.com/CherryHQ/cherry-studio.
