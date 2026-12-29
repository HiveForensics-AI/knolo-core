# nanobot example

Use HKUDS nanobot's native MCP tool registry to query a local, pinned Knolo
knowledge image. The smoke uses nanobot's real `connect_mcp_servers` and
`ToolRegistry` over stdio, not a mock MCP client or a language model.

From the repository root, using Node 20+ and Python 3.12:

```sh
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
npm run build --workspace @knolo/exchange
python3.12 -m venv .venv-nanobot
. .venv-nanobot/bin/activate
python -m pip install -r examples/nanobot/requirements.txt
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
python examples/nanobot/smoke.py "$config"
```

The existing fixture generator creates a new temporary directory with two
synthetic refund policy chunks, an image, a default-deny policy granting
`mcp:reader` query/read on chunks, SHA-256/state-root pins, and a writable audit
directory. The smoke checks:

- Only the four explicitly allowed Knolo tools are registered under nanobot's
  `mcp_knolo_` prefix.
- Search returns one relevant excerpt with the pinned state root and a persisted
  query receipt. Get returns the corresponding object's content; verify and
  status agree with the pin.
- The Knolo CLI exports the actual receipt and independently replays the query
  and authorization against the local image (`record-and-replay`, `allow`).
- A stale state root and unavailable audit storage surface as tool errors through
  nanobot's registry, without treating them as successful results.

The test prints JSON with the actual receipt id, state root, excerpt, tool names,
negative cases, and replay integrity. It requires network access only for the
initial dependency installation; the smoke starts a local subprocess with no
API keys or model calls. It doesn't launch the nanobot chat UI or test a live
provider. After the smoke, remove the generated fixture directory if no longer
needed. The test's second server uses a temporary config copy and never rewrites
the input configuration.

For configuring your own nanobot installation, follow the
[native configuration guide](../../docs/integrations/nanobot.md).
