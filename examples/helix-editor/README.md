# Helix Editor (hx)

Stdio MCP configuration for [Helix Editor](https://helix-editor.com/) MCP-enabled assistant bridges (`lsp-ai` / external terminal AI helpers). Mounts pinned local Knowledge Images read-only over stdio with zero listening sockets and cryptographic audit receipts.

## Files

- [`mcp_config.json`](mcp_config.json) — standard pinned `@knolo/mcp@0.2.6` stdio server spec for MCP-capable Helix assistants
- [`languages.toml`](languages.toml) — Helix `~/.config/helix/languages.toml` stanza showing the pinned stdio command and absolute `--config` argument
- [`smoke.mjs`](smoke.mjs) — offline smoke test validating both config files, live `@knolo/mcp` stdio calls (`knolo_status`, `knolo_verify`, `knolo_search`), receipt pin verification, and fail-closed startup on missing config

## Configuration

Replace `/absolute/knolo-mcp.json` in [`mcp_config.json`](mcp_config.json) and [`languages.toml`](languages.toml) with the absolute path to your `knolo-mcp.json`. A missing or relative path fails closed before serving requests.

## Offline smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/helix-editor/smoke.mjs
```

Runs completely offline with zero network calls.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## Related

- [Helix Editor (hx) integration](../../docs/integrations/helix-editor.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

## License

Apache-2.0
