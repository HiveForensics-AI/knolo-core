# FastGPT Integration

This example configures the published Knolo MCP stdio server
(`@knolo/mcp@0.2.7`) for FastGPT MCP toolset workflows. Knolo does not call a
model, does not read a model API key, and does not open a network port; the
FastGPT host owns the model and workflow execution.

## Files

- `mcp-config.json`: Stdio MCP server definition pinning
  `npx -y @knolo/mcp@0.2.7 --config /absolute/path/to/knolo-mcp.json`.
- `workflow-toolset.json`: Sample FastGPT MCP toolset descriptor referencing the
  four read-only Knolo tools (`knolo_status`, `knolo_verify`, `knolo_search`,
  `knolo_get`) with empty model and API key fields.
- `smoke.mjs`: Offline automated `node --test` smoke suite verifying config
  pins, live local workspace stdio MCP execution (`initialize`, `tools/list`,
  `knolo_status`, `knolo_verify`, `knolo_search` + on-disk `qr_` receipt,
  `knolo_get`), and fail-closed rejection on missing/relative `--config`,
  tampered image bytes, tampered `sha256`/`stateRoot` pins, and unwritable
  `auditDir` (`AUDIT_UNAVAILABLE`).

## Prerequisites (from the repository root)

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
```

## Run the offline smoke test

```bash
node --test examples/fastgpt/smoke.mjs
```

## Transport note

Knolo's MCP server speaks stdio only (`npx -y @knolo/mcp@0.2.7 --config
/absolute/knolo-mcp.json`). This repository does not open a port, does not put
Knolo behind an HTTP/SSE proxy, and does not ship a container. Deployments
that require an HTTP MCP endpoint in FastGPT must configure their own host-side
stdio bridge outside this repository.

A receipt is an integrity check; it does not mean a claim is proven.
Verification checks the pinned image bytes, state root, policy root, and
replayed query result.

See also [`docs/integrations/fastgpt.md`](../../docs/integrations/fastgpt.md)
and the [`@knolo/mcp` README](../../packages/mcp/README.md).

## License

Apache-2.0
