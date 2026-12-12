# Amp

MCP server configuration for [Amp](https://ampcode.com) (Sourcegraph Amp). The
server runs locally over stdio, needs no API key, and does not listen on a
network port. The host owns the model.

## Configuration

Amp reads local MCP servers from the dotted `amp.mcpServers` key (not a bare
`mcpServers` key) in either:

- Workspace settings: `.amp/settings.json`
- User settings (macOS / Linux): `~/.config/amp/settings.json`
- User settings (Windows): `%USERPROFILE%\.config\amp\settings.json`

When the same server name is defined in multiple places, Amp resolves
`--mcp-config` CLI flags before workspace `.amp/settings.json`, and workspace
settings before user `settings.json`.

The sample is [`settings.json`](settings.json):

```json
{
  "amp.mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.4", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path to a Knolo MCP config
pointing at a pinned local Knowledge Image, its policy file, and an `auditDir`.
A missing or relative config path fails closed before serving any tool. `npx`
and Node 20+ must be on the `PATH` Amp uses.

You can also register the same pinned stdio entry with the Amp CLI:

```bash
# Workspace (.amp/settings.json)
amp mcp add --workspace knolo -- npx -y @knolo/mcp@0.2.4 --config /absolute/knolo-mcp.json

# User settings (~/.config/amp/settings.json)
amp mcp add knolo -- npx -y @knolo/mcp@0.2.4 --config /absolute/knolo-mcp.json
```

If Amp will run without network access, warm the same npm cache Amp uses
beforehand:

```bash
npx -y @knolo/mcp@0.2.4 --help
```

## Tools

Without a `kar` or `kite` mount configuration, the server exposes four
read-only tools:

- `knolo_status` — list caller-visible verified mounts and state roots
- `knolo_verify` — recompute and verify the mounted image SHA-256 and V5 roots
- `knolo_search` — deterministic search over pinned images; writes an
  `openclaw-knolo-query-v1` receipt to `auditDir` before returning hits
- `knolo_get` — read an authorized evidence object at the `stateRoot` returned
  by `knolo_search`

Pins, policy, caller identity (`agentId`), and `auditDir` stay in
`knolo-mcp.json`. Tool arguments cannot override the caller, the mounted image,
or the policy.

## Portable receipts and citations

Every `knolo_search` call writes a `qr_<24-hex>.json` receipt file in
`auditDir`. You can export a caller-redacted portable receipt bundle, verify it
offline against the pinned image, and produce a `knolo-verified-answer-v1`
citation object:

```bash
knolo receipt export qr_<id> --config /absolute/knolo-mcp.json --redact --out answer.receipt.json
knolo receipt verify answer.receipt.json --pack /absolute/image.v5
knolo receipt cite answer.receipt.json --pack /absolute/image.v5
```

A receipt is an integrity check. It does not mean a claim is proven.

## Smoke test

From the repository root, after building the workspace packages:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
node examples/amp/smoke.mjs
```

`smoke.mjs` runs completely offline with zero external API keys, no network
calls, and no hardcoded machine paths. It:

1. Validates `examples/amp/settings.json` against Amp's `amp.mcpServers` schema
   and the workspace `@knolo/mcp` version pin.
2. Creates a temporary workspace containing a copy of the pinned
   [`examples/glama`](../glama/README.md) image and policy plus a generated
   `knolo-mcp.json` (`agentId: "amp"`).
3. Verifies startup fail-closed behavior for a missing config file, a relative
   config path, and a wrong `sha256` pin.
4. Launches the local workspace `@knolo/mcp` stdio server using the CLI flag
   shape parsed from `settings.json`, and exercises `initialize`,
   `tools/list` (checking `readOnlyHint`), `knolo_status`, `knolo_verify`,
   `knolo_search`, `knolo_get`, stale-`stateRoot` rejection, and runtime image
   tamper detection via `knolo_verify`.
5. Exports a caller-redacted `knolo-receipt-bundle-v1` via
   `packages/cli/bin/knolo.mjs`, verifies it with both `knolo receipt verify`
   and `knolo receipt cite`, cross-checks `@knolo/tools` `citeReceiptBundle`,
   and confirms fail-closed rejection when bundle content, raw bundle bytes, or
   image bytes are tampered.
6. Cleans up its temporary directory on exit.

## Related

- [`@knolo/mcp` README](../../packages/mcp/README.md)
- [Portable receipt bundle](../../docs/guides/receipt-bundle.md)
- [Verified answer](../../docs/guides/verified-answer.md)
- [`examples/glama`](../glama/README.md)

---

## License

Apache-2.0
