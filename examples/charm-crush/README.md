# Charm Crush

MCP server config for [Charm Crush](https://github.com/charmbracelet/crush).
The server runs locally over stdio and does not call a model or read an API
key. Crush owns the model and terminal session.

## Configuration

Charm Crush reads MCP server definitions from `.crush.json` in the project root
or `~/.config/crush/crush.json` globally (`%LOCALAPPDATA%\crush\crush.json` on
Windows). Unlike `mcpServers` hosts, Crush declares MCP servers under the
top-level `mcp` object with `type: "stdio"`. The sample is
[`.crush.json`](.crush.json):

```json
{
  "$schema": "https://charm.land/crush.json",
  "mcp": {
    "knolo": {
      "type": "stdio",
      "command": "npx",
      "args": [
        "-y",
        "@knolo/mcp@0.2.7",
        "--config",
        "/absolute/knolo-mcp.json"
      ],
      "timeout": 60,
      "disabled": false
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` Crush uses. `timeout`
is measured in seconds and `disabled: false` enables the server for agents. The
server does not listen on a port and has no remote URL.

## Tools, receipts, and citations

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt (`qr_...`) per
searched mount before returning hits. To export, verify, and emit a
`knolo-verified-answer-v1` citation object offline:

```bash
npx -y @knolo/cli@6.2.14 receipt export <receipt-id> --config /absolute/knolo-mcp.json --out ./bundle.json
npx -y @knolo/cli@6.2.14 receipt verify ./bundle.json --pack /absolute/knowledge.v5
npx -y @knolo/cli@6.2.14 receipt cite ./bundle.json --pack /absolute/knowledge.v5
```

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the pinned image bytes, the state root, and the policy
root. An unwritable `auditDir` returns `AUDIT_UNAVAILABLE` and no hits.

## Smoke test

From the repository root, after building `@knolo/core`, `@knolo/tools`, and
`@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
node examples/charm-crush/smoke.mjs
```

`smoke.mjs` parses and validates `.crush.json` against Charm Crush's
`https://charm.land/crush.json` `mcp` stdio schema (`type: "stdio"`,
`disabled: false`, positive integer `timeout`), translates the parsed `command`
and `args` to the local workspace `@knolo/mcp` binary, mounts two pinned V5
Knowledge Images ([`examples/glama`](../glama/README.md) and a temporary
terminal-ops fixture), drives `@knolo/mcp` over stdio through `initialize`,
`tools/list`, `knolo_status`, `knolo_verify`, `knolo_search`, and `knolo_get`,
confirms per-pack `qr_` receipts match hits, runs offline `knolo receipt
export`, `verify`, and `cite` (`knolo-verified-answer-v1`), and confirms
missing configs, relative `--config` paths, tampered `sha256` and `stateRoot`
pins, and unwritable `auditDir` fail closed. The live Crush CLI binary was not
executed in this offline test; the smoke test does not call `npx`, Crush, a
model, or the network.

## Related

- [Charm Crush integration](../../docs/integrations/charm-crush.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md)
- [Portable receipt bundle guide](../../docs/guides/receipt-bundle.md)
- [Verified answer guide](../../docs/guides/verified-answer.md)

---

## License

Apache-2.0
