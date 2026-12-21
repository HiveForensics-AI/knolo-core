# DeerFlow

Stdio MCP configuration, skill file, and offline smoke test for using Knolo Knowledge Images inside [DeerFlow](https://github.com/bytedance/deer-flow) (`bytedance/deer-flow`).

`@knolo/mcp` runs locally over stdio, verifies pinned `sha256` / `stateRoot` digests before serving tools, and writes query receipts without calling a model or opening network connections.

## Files

- [`extensions_config.example.json`](extensions_config.example.json): DeerFlow `extensions_config.json` snippet registering `@knolo/mcp@0.2.6` over `stdio`.
- [`knolo-mcp.example.json`](knolo-mcp.example.json): Sample Knolo MCP mount configuration (`agentId`, `auditDir`, pinned `sha256` / `stateRoot`, and `policyPath`).
- [`SKILL.md`](SKILL.md): DeerFlow-compatible skill instructing research subagents to call `knolo_status`, `knolo_search`, `knolo_get`, and `knolo_verify` and cite `receiptId` values.
- [`smoke.mjs`](smoke.mjs): Offline Node.js smoke test that validates the example configs, builds a temporary V5 Knowledge Image fixture, spawns `@knolo/mcp` over stdio, and verifies `tools/list`, `knolo_status`, `knolo_search`, `knolo_get`, and `knolo_verify`.

## Setup

### 1. Build or install a Knowledge Image

Install `@knolo/cli` (or run from this repo) and build/pin a V5 Knowledge Image:

```bash
npx -y @knolo/cli@6.2.13 build ./knowledge --out ./knowledge.v5
npx -y @knolo/cli@6.2.13 inspect ./knowledge.v5
```

Copy [`knolo-mcp.example.json`](knolo-mcp.example.json) to `/absolute/path/to/knolo-mcp.json` and fill in the absolute `path`, `policyPath`, `auditDir`, `sha256`, and `stateRoot` printed by `inspect`.

### 2. Wire `extensions_config.json` in DeerFlow

Merge `mcpServers.knolo` from [`extensions_config.example.json`](extensions_config.example.json) into DeerFlow's `extensions_config.json`, replacing `/absolute/path/to/knolo-mcp.json` with your real config path:

```json
{
  "mcpServers": {
    "knolo": {
      "enabled": true,
      "type": "stdio",
      "command": "npx",
      "args": [
        "-y",
        "@knolo/mcp@0.2.6",
        "--config",
        "/absolute/path/to/knolo-mcp.json"
      ],
      "env": {},
      "tool_name_prefix": true,
      "session_init_timeout": 60,
      "tool_call_timeout": 60,
      "description": "Read-only Knolo Knowledge Image retrieval and verifiable evidence receipts (knolo_search, knolo_get, knolo_verify, knolo_status)"
    }
  }
}
```

Node.js 20+ and `npx` must be on `PATH`. Keep `args` pointed at an absolute `knolo-mcp.json` path; `@knolo/mcp` fails closed if the config or pin does not match.

### 3. Install the DeerFlow skill

Copy [`SKILL.md`](SKILL.md) into DeerFlow's custom skills directory so research subagents follow Knolo citation and receipt verification rules:

```bash
mkdir -p /path/to/deer-flow/skills/custom/knolo-grounding
cp examples/deerflow/SKILL.md /path/to/deer-flow/skills/custom/knolo-grounding/SKILL.md
```

## Run the offline smoke test

From the repository root (Node.js 20+):

```bash
npm install
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
node --test examples/deerflow/smoke.mjs
```

The smoke test requires no network access or LLM API keys. It validates [`extensions_config.example.json`](extensions_config.example.json) and [`knolo-mcp.example.json`](knolo-mcp.example.json), creates a temporary `.v5` Knowledge Image, spawns `packages/mcp/bin/knolo-mcp.mjs` over stdio, and verifies `tools/list`, `knolo_status`, `knolo_search`, `knolo_get`, and `knolo_verify`.

## Upstream DeerFlow submission

Submitting a docs or community skill PR to `bytedance/deer-flow` is a manual step outside `knolo-core`.

## Related

- [`@knolo/mcp` README](../../packages/mcp/README.md)
- [MCP stdio client smoke example](../mcp-stdio-client/README.md)
- [Receipt bundle guide](../../docs/guides/receipt-bundle.md)

---

## License

Apache-2.0
