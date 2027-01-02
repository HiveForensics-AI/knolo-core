# Augment Code

Augment Code can launch the published Knolo MCP server locally over stdio from
VS Code or JetBrains settings. The example config is
[`examples/augment-code/settings.json`](../../examples/augment-code/settings.json).
Knolo does not call a model and does not read an API key. Augment Code owns the
model.

## Configuration

In VS Code, open the Command Palette (`Ctrl+Shift+P` on Windows/Linux or
`Cmd+Shift+P` on macOS), run **Augment: Edit Settings**, and merge the
`augment.advanced.mcpServers` array entry into your `settings.json`:

```json
{
  "augment.advanced": {
    "mcpServers": [
      {
        "name": "knolo",
        "command": "npx",
        "args": [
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

Alternatively, open the Augment Settings Panel (gear icon in the Augment side
panel), scroll to **MCP**, and add the server via **Import from JSON** (or
register the same stdio server in `~/.augment/settings.json`).

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP config
pointing at a pinned local Knowledge Image. A missing or relative path fails
closed. `npx` and Node 20+ must be on the `PATH` Augment Code uses.

`@knolo/mcp@0.2.7` is the npm release (matching `@knolo/core@6.2.8`,
`@knolo/tools@0.2.5`, and `@knolo/cli@6.2.14`). The server speaks stdio only:
it does not listen on a port and has no remote URL.

## Security and verification boundaries

Pins, policy, and the audit directory stay in `knolo-mcp.json`. Tool arguments
from Augment Code cannot set the caller identity, mount path, SHA-256 or
`stateRoot` pin, or policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt (`qr_...`) per
searched mount before returning hits. Each hit carries `imageId`, `objectId`,
`stateRoot`, `planRoot`, `resultRoot`, and `receiptId`. Use
`knolo receipt export`, `knolo receipt verify`, and `knolo receipt cite` to
produce a `knolo-verified-answer-v1` citation object offline (see
[Portable receipt bundle](../guides/receipt-bundle.md) and
[Verified answer](../guides/verified-answer.md)).

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the pinned image bytes, the state root, and the policy
root. The server does not download images, write knowledge, or call a model. An
unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

## Offline smoke test

From a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
node examples/augment-code/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). Additional example notes
are in [`examples/augment-code/README.md`](../../examples/augment-code/README.md).
