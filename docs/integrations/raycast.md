# Raycast

Raycast can launch the published Knolo MCP server locally over stdio through
the Raycast Model Context Protocol extension. The example config is
[`examples/raycast/mcp-config.json`](../../examples/raycast/mcp-config.json).
Knolo does not call a model and does not read an API key. Raycast AI owns the
model.

## Configuration

Open Raycast, run **Manage MCP Servers**, and choose **Show Config File in
Finder** to edit `mcp-config.json` in the extension support directory. Add the
`mcpServers.knolo` entry (or paste the same JSON block into **Install Server**):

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
pointing at your pinned local Knowledge Image. A missing or relative path fails
closed.

`@knolo/mcp@0.2.7` is the npm release (matching `@knolo/core@6.2.8`,
`@knolo/tools@0.2.5`, and `@knolo/cli@6.2.14`). The server speaks stdio only:
it does not listen on a port and has no remote URL.

Because Raycast launches GUI subprocesses on macOS with a minimal `PATH`, make
sure Node 20+ and `npx` are on Raycast's `PATH`, or replace `"npx"` with the
absolute path to your Node 20+ `npx` binary (for example
`/opt/homebrew/bin/npx`).

## Security and verification boundaries

Pins, policy, and the audit directory stay inside `knolo-mcp.json`. Tool
arguments from Raycast cannot set the caller identity, mount path, SHA-256 or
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
node examples/raycast/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). Additional example notes
are in [`examples/raycast/README.md`](../../examples/raycast/README.md).
