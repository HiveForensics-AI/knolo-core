# Trae IDE + Knolo MCP

Connect [Trae IDE](https://www.trae.ai/) to the published `@knolo/mcp` stdio
server so Trae agents can search and cite pinned local V5 Knowledge Images
without sending documents to an external vector store or calling a model inside
Knolo.

## Setup

1. Create a Knolo MCP config file pointing at one or more pinned local
   Knowledge Images (see the
   [`@knolo/mcp` README](../../packages/mcp/README.md) for the full config
   schema).
2. Add the `mcpServers.knolo` block from [`mcp.json`](./mcp.json) to either:
   - **Project scope:** `.trae/mcp.json` at the workspace root (then enable
     **Project MCP** under **Settings > MCP** in Trae), or
   - **Global scope:** Trae's **Settings > MCP** manual JSON configuration.
3. Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
   config file. A missing or relative config path fails closed before the
   server serves tools.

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

### Windows note

On Windows, `npx` is a `.cmd` shim. If Trae cannot spawn `npx` directly in your
environment, wrap it via `"command": "cmd"` with
`"args": ["/c", "npx", "-y", "@knolo/mcp@0.2.7", "--config", "<absolute-path>"]`
or invoke `node` directly with a local `@knolo/mcp` installation. Live Trae IDE
desktop UI execution was not run in this offline verification environment; the
config shape and full stdio MCP protocol flow are verified offline below.

## Offline receipt verification and citation

`knolo_search` writes an `openclaw-knolo-query-v1` receipt (`qr_...`) into
`auditDir` before returning hits. Each hit binds `imageId`, `objectId`,
`stateRoot`, `planRoot`, `resultRoot`, and `receiptId`.

Export, verify, and cite a receipt offline with `@knolo/cli@6.2.14`:

```bash
knolo receipt export <receipt-id> --config /absolute/knolo-mcp.json --out bundle.json
knolo receipt verify bundle.json --pack /absolute/pack.v5
knolo receipt cite bundle.json --pack /absolute/pack.v5
```

See [Portable receipt bundle](../../docs/guides/receipt-bundle.md) and
[Verified answer](../../docs/guides/verified-answer.md) for the
`knolo-verified-answer-v1` contract.

## Trust boundaries

- `@knolo/mcp@0.2.7` speaks **stdio only**. It does not listen on a network
  port, accept a remote URL, download images, mutate packs, or call an LLM.
- Caller identity (`agentId`), `sha256` / `stateRoot` pins, `policyPath`, and
  `auditDir` remain locked in the Knolo MCP config file and cannot be
  overridden by tool arguments.
- An unwritable `auditDir` fails closed with `AUDIT_UNAVAILABLE` and returns no
  hits. A receipt is an integrity proof over pinned bytes and policy, not proof
  that an underlying statement is factually true.

## Offline smoke test

From a `knolo-core` checkout (Node 20+):

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
node examples/trae/smoke.mjs
```

See also [`docs/integrations/trae.md`](../../docs/integrations/trae.md).
