# Kani with Knolo over stdio

Refs #294 · Lane 2 · Apache-2.0

Use Kani’s tools_from_mcp_servers context to register AIFunctions on a Kani instance. The offline engine fails on prediction. The smoke calls agent.functions directly. Kani 1.10 expects the MCP 1.x inputSchema field. Optional prompts and resources discovery warnings are expected.

From the repository root on Linux with Node 24 and Python 3.12:

```sh
npm ci
npm run build -w @knolo/core
npm run build -w @knolo/box
npm run build -w @knolo/mcp
cd examples/kani
python3.12 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python -m unittest test_rejection
python smoke.py
```

Dependencies require downloads. The smoke needs no model credentials or network.
It exports a synthetic skills-only image into a temporary home, checks
`knolo_status` and `knolo_verify`, searches DX619 with `knolo_search`,
then retrieves the exact chunk through `knolo_get`. It checks the object ID,
receipt ID and state root, accepts the original cobalt tag quote and rejects
the silver variant. This checks text and provenance only.

Passed with workspace and npm @knolo/mcp 0.2.7 on Linux. Both sessions
succeeded around an intentional SHA-256 mismatch (expect IMAGE_INVALID).
All three server processes exited. Set MCP_BIN to an absolute path to a
trusted knolo-mcp.mjs to repeat with a separate installation.

The wrong-pin probe checks only the expected SDK initialization error and confirms IMAGE_INVALID separately through the server CLI. Other errors and unexpected registration fail the smoke.
