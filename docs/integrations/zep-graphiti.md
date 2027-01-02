# Zep Graphiti

Hosts using [Graphiti](https://github.com/getzep/graphiti)
(`graphiti-core==1.0.1`) for temporal episodic memory can attach `@knolo/mcp`
over stdio to pair mutable graph episodes with immutable, SHA-256-pinned
Knowledge Images. The example is
[`examples/zep-graphiti`](../../examples/zep-graphiti/README.md) with
[`examples/zep-graphiti/mcp-config.json`](../../examples/zep-graphiti/mcp-config.json)
and
[`examples/zep-graphiti/episode-bridge.mjs`](../../examples/zep-graphiti/episode-bridge.mjs).
Knolo does not call a model, does not connect to FalkorDB or Neo4j, and does
not read provider API keys.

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

Replace `/absolute/knolo-mcp.json` with the absolute path to a Knolo MCP config
pointing at a pinned local Knowledge Image. A missing or relative config path
fails closed. `@knolo/mcp@0.2.7` is the npm release. The server speaks stdio
only, does not listen on a port, and has no remote URL.

## Pairing temporal episodes with pinned receipts

Graphiti tracks how agent-observed facts evolve across episodes, while Knolo
serves read-only, content-addressed V5 Knowledge Images with policy checks and
`openclaw-knolo-query-v1` audit receipts. Storing the returned `qr_` receipt
id, `objectId`, and `stateRoot` via `buildGraphitiEpisodeProvenance` keeps
Graphiti episodes traceable to the exact pinned Knowledge Image without
mutating the image itself.

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins,
policy, and the audit directory stay in the config file. Tool arguments cannot
set the caller, the image, or the policy.

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root.

The server does not download images, write knowledge, or call a model. An
unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits. A tampered
`sha256`, tampered `stateRoot`, or modified image file fails closed with
`IMAGE_INVALID`.

## Offline smoke test

From a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node --test examples/zep-graphiti/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). Graphiti documentation is
at https://github.com/getzep/graphiti.
