# PraisonAI + Knolo MCP example

Connect a PraisonAI MCP client to the local, read-only Knolo MCP server. The example uses a synthetic knowledge image and no private data. Knolo returns receipts recording query activity; a receipt or image-integrity check is not proof that a claim is true.

## Reproduce the no-model smoke test

From this directory, with Node.js 20+, npm and Python 3.10–3.14 in a fresh virtual environment:

```sh
npm ci
python -m pip install 'praisonaiagents[mcp]==1.9.8'
node fixture.mjs
python smoke.py
python -m unittest -v test_integration
```

The npm lockfile pins `@knolo/mcp` 0.2.5 and `@knolo/core` 6.2.6. PraisonAI is pinned but pip transitive dependencies are not locked. The fixture builder adapts the [Knolo MCP README example](../../packages/mcp/README.md) under Apache-2.0. The generated fixture and audit records are local artifacts and should not be committed.

The smoke starts the real MCP server via PraisonAI, discovers four tools, searches, checks receipt fields against the response, verifies the mounted image's pinned integrity/state root, and retrieves the same content. `knolo_verify` does **not** cryptographically verify or replay the query receipt. No model call or model credentials are needed. Tested with Node 20.19.2, Python 3.14.4 and PraisonAI 1.9.8.

## Use a configured knowledge image

```sh
python integration.py --server /absolute/path/to/knolo-mcp.mjs --config /absolute/path/to/knolo-mcp.json
```

Optional `--question` starts a model-backed PraisonAI agent. This requires a configured model, may incur charges, and its generated answers have not been tested here. Only run trusted local server and config files. The connector passes arguments separately and does not invoke a shell.
