# Zep Graphiti

MCP stdio configuration and episode provenance helper pairing
[Graphiti](https://github.com/getzep/graphiti) (`graphiti-core==1.0.1`)
temporal knowledge graphs with immutable, SHA-256-pinned Knolo Knowledge Images
served by `@knolo/mcp@0.2.7`. Knolo does not call a model, does not connect to
Neo4j or FalkorDB, and does not read API keys.

## Configuration

Add the `knolo` MCP server entry in [`mcp-config.json`](mcp-config.json)
alongside your Graphiti MCP host configuration:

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

Replace `/absolute/knolo-mcp.json` with the absolute path to your pinned
`knolo-mcp.json`. A missing or relative path fails closed. Use
`buildGraphitiEpisodeProvenance` in [`episode-bridge.mjs`](episode-bridge.mjs)
to attach the returned `qr_` receipt id, `objectId`, and `stateRoot` when
recording grounded episodes into Graphiti without mutating the pinned Knolo
Knowledge Image.

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node --test examples/zep-graphiti/smoke.mjs
```

`smoke.mjs` runs offline with zero database, LLM, or network dependencies: it
validates `mcp-config.json`, `requirements.txt`, and `episode-bridge.mjs`,
mounts the pinned demo image in [`examples/glama`](../glama/README.md) over
stdio, converts a live `knolo_search` response into a Graphiti episode
provenance envelope, verifies `knolo_get`, `knolo_verify`, and on-disk `qr_`
receipt creation, and confirms fail-closed rejection on missing/relative
config, unwritable `auditDir` (`AUDIT_UNAVAILABLE`), tampered `sha256`,
tampered `stateRoot`, and tampered image bytes (`IMAGE_INVALID`).

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [Zep Graphiti integration](../../docs/integrations/zep-graphiti.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## License

Apache-2.0
