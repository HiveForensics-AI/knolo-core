# DeepSeek Harness (DSH) — Knolo MCP integration

[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH) is an agent harness with a pluggable local MCP client. This example adds the read-only Knolo MCP server `@knolo/mcp@0.2.6` to a DSH profile so a DSH agent can search, read, verify and report on a pinned local Knowledge Image.

It is the "another MCP client" host route: no separate Knolo adapter code is required — DSH's `@deepseek-ai/dsh-mcp-client` launches the published stdio server and exposes its tools as `mcp__knolo__*`.

## Add the MCP server

Add this entry to the `insert:` list in your DSH profile patch (for the desktop profile on this machine that is `~/.dsh/profiles/desktop/cordis.patch.yml`; use whichever profile you run). Replace both placeholder paths with the absolute path of your pinned `knolo-mcp.json`:

```yaml
- insert:
    - id: mcp-knolo
      name: "@deepseek-ai/dsh-mcp-client"
      config:
        serverName: knolo
        transport: stdio
        command: npx
        args: ["-y", "@knolo/mcp@0.2.6", "--config", "/absolute/path/to/knolo-mcp.json"]
        env:
          KNOLO_MCP_CONFIG: /absolute/path/to/knolo-mcp.json
        toolCallTimeoutMs: 60000
```

The stdio fields (`transport`, `command`, `args`, `env`, `cwd`) are those accepted by `@deepseek-ai/dsh-mcp-client`. A missing config fails closed inside Knolo, per Knolo's design. Restart DSH after editing the profile.

If you already have an MCP entry in the same `insert:` list, merge the `mcp-knolo` list item into that list rather than adding a second top-level `insert:`.

## Tools exposed

`knolo_search`, `knolo_get`, `knolo_verify`, `knolo_status` (plus the optional KAR/KITE tools if your config includes those blocks). They are exported to the DSH agent as `mcp__knolo__knolo_search`, etc.

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/deepseek-harness/smoke.mjs
```

`smoke.mjs` validates the profile-patch snippet, mounts the pinned demo image in
[`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`, runs
`initialize`, `tools/list`, `knolo_status`, `knolo_search`, and `knolo_verify`
over stdio, confirms a `qr_` receipt file is written to `auditDir`, and confirms
that a missing config fails closed. It does not call `npx` and does not contact
the network.

To try a live run with your own image, build one with `@knolo/box` and point a
DSH profile at the resulting `knolo-mcp.json` (see above).

Receipts are integrity checks, not truth claims.

## Related

- Knolo docs: [`docs/guides/pack-share-mount.md`](../../docs/guides/pack-share-mount.md), [`docs/guides/verified-answer.md`](../../docs/guides/verified-answer.md)
- `@knolo/mcp` package README: [`packages/mcp/README.md`](../../packages/mcp/README.md)
- DSH MCP client: `@deepseek-ai/dsh-mcp-client` (configured under the DSH profile)

## License

Apache-2.0
