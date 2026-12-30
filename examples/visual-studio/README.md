# Visual Studio 2022/2026 + Knolo MCP

Connect Visual Studio 2022 (17.14+) and Visual Studio 2026 Copilot Chat Agent
Mode to the published `@knolo/mcp` stdio server so Visual Studio agents can
search and cite pinned local V5 Knowledge Images without calling a model inside
Knolo or opening a network port.

## How Visual Studio differs from VS Code

Visual Studio 2022/2026 uses its own solution and user `.mcp.json` discovery
paths (distinct from Visual Studio Code's `.vscode/mcp.json`) and expects a
top-level `servers` map with `"type": "stdio"`:

- **Solution-level (Git-tracked):** `<SOLUTIONDIR>/.mcp.json`
- **User solution-specific:** `<SOLUTIONDIR>/.vs/mcp.json`
- **User global:** `%USERPROFILE%/.mcp.json`

## Setup

1. Create a Knolo MCP config file pointing at one or more pinned local
   Knowledge Images (see the
   [`@knolo/mcp` README](../../packages/mcp/README.md)).
2. Copy [`mcp.json`](./mcp.json) to `<SOLUTIONDIR>/.mcp.json` (or
   `<SOLUTIONDIR>/.vs/mcp.json` / `%USERPROFILE%/.mcp.json`).
3. Replace `/absolute/knolo-mcp.json` with the full absolute path to your
   Knolo MCP config file (for example, a Windows drive-qualified path on
   Visual Studio for Windows). A missing or relative config path fails closed.

```json
{
  "servers": {
    "knolo": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.7", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

### Windows launcher note

On Windows, `npx` is a `.cmd` shim. If Visual Studio cannot spawn `npx`
directly in a restricted shell, point `"command"` at `node` with a locally
installed `@knolo/mcp` entrypoint or use `"command": "cmd"` with
`"args": ["/c", "npx", "-y", "@knolo/mcp@0.2.7", "--config", "<absolute-path>"]`.
Live Visual Studio IDE execution was not run in this offline verification
environment; the `.mcp.json` schema and full stdio MCP protocol flow are
verified offline below.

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
  port, accept a remote URL, download images, mutate packs, or call a model.
- Caller identity (`agentId`), `sha256` / `stateRoot` pins, `policyPath`, and
  `auditDir` remain locked in the Knolo MCP config file and cannot be
  overridden by tool arguments.
- An unwritable `auditDir` fails closed with `AUDIT_UNAVAILABLE` and returns no
  hits. A receipt is an integrity check over pinned bytes and policy, not proof
  that an underlying statement is factually true.

## Offline smoke test

From a `knolo-core` checkout (Node 20+):

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
node examples/visual-studio/smoke.mjs
```

See also
[`docs/integrations/visual-studio.md`](../../docs/integrations/visual-studio.md).
