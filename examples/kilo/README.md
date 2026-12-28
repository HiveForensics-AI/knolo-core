# kilo

MCP server config for [Kilo Code](https://kilocode.ai). The server runs
over stdio and does not need an API key.

## Configuration

```jsonc
{
  "mcp": {
    "servers": {
      "knolo": {
        "type": "local",
        "command": [
          "npx",
          "-y",
          "@knolo/mcp@0.2.6",
          "--config",
          "/absolute/knolo-mcp.json"
        ],
        "codemode": false
      }
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the path to a Knolo MCP config
pointing at a pinned local Knowledge Image. The config must be an absolute
path. `npx` and Node 20+ must be on the PATH.

## Install

Add the `mcp.servers.knolo` entry to your project `kilo.jsonc`. The CLI,
VS Code, and JetBrains clients all read the same file. Set `codemode` to
`false` so the Knolo tools stay on the tool list.

Kilo prefixes tool names with the server name, so the session shows
`knolo_knolo_search`, `knolo_knolo_get`, `knolo_knolo_verify`, and
`knolo_knolo_status`. They map to the underlying `knolo_search`,
`knolo_get`, `knolo_verify`, and `knolo_status` tools.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

Receipts are integrity checks, not truth claims.

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
node examples/kilo/smoke.mjs
```

The smoke runs offline. It parses `kilo.jsonc` (JSONC), checks the
`mcp.servers.knolo` block stays a pinned local stdio server with `codemode:
false` and an absolute `--config` path, then drives the workspace server over
stdio against the pinned `examples/glama` image: initialize, tools/list,
`knolo_status`, a `knolo_search` that returns a `qr_` receipt into the audit
directory, and a missing config that fails closed. The root `npm test` runs the
same file.

## Related

- [Kilo Code integration](../../docs/integrations/kilo-code.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0
