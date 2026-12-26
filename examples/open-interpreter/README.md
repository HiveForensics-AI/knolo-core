# Open Interpreter

Local code-agent integration for [Open Interpreter](https://www.openinterpreter.com/) connecting sessions to a pinned local Knolo Knowledge Image via `@knolo/mcp@0.2.6` over stdio.

## Files

- [`mcp_config.json`](mcp_config.json) — pinned `@knolo/mcp@0.2.6` stdio server config
- [`open_interpreter_knolo.py`](open_interpreter_knolo.py) — read-only stdio profile builder and `knolo_search` query helper returning `qr_` audit receipt IDs
- [`smoke.mjs`](smoke.mjs) — offline smoke test validating config, Python helper contract, live `@knolo/mcp` stdio calls (`knolo_status`, `knolo_verify`, `knolo_search`), pinned receipt match, and fail-closed startup on missing config

## Configuration

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.6", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

## Offline smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/open-interpreter/smoke.mjs
```

Runs completely offline with zero network calls or shell side effects.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## Related

- [Open Interpreter integration](../../docs/integrations/open-interpreter.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

## License

Apache-2.0
