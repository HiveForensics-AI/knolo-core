# Flowise

Flowise can call the published Knolo MCP server over stdio from an
Agentflow Custom MCP node. The example is
[`examples/flowise`](../../examples/flowise/README.md). Knolo does not
call a model and does not read an API key. A flow run belongs to the host.

The Custom MCP node takes one JSON value:

```json
{
  "command": "npx",
  "args": ["-y", "@knolo/mcp@0.2.5", "--config", "/absolute/knolo-mcp.json"]
}
```

`@knolo/mcp@0.2.5` is the npm release. A mount without a `kar` block
exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`.
A mount with a `kar` block also exposes `knolo_kar_evaluate`,
`knolo_kar_verify`, and `knolo_cortex_verify`. Pins, policy, and the
audit directory stay in the config file. Tool arguments cannot set the
caller.

## What a search returns

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it
returns hits. Each hit carries an object id and the image state root.
`examples/flowise/flow.json` is an importable chatflow wiring that node
to a Tool Agent. The offline smoke starts the same stdio command with
the MCP Python SDK, lists the four tools, runs one search for
`enterprise refunds` against a fixture image, verifies the image, reads
the hit back, and checks the fail-closed `AUDIT_UNAVAILABLE` path. Each kept term is a whole word. Unquoted
stopwords and terms shorter than 3 characters are dropped. The smoke
does not start Flowise and does not call a model.

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy
root.

`SATISFIED` from `knolo_kar_evaluate` means the evidence requirements in
the plan were met. It does not mean a claim is proven.

The server does not download images, write knowledge, or call a model.

## Python

Python 3.11 or newer and `mcp` 2.3.0, for the smoke only:

```bash
python -m pip install -r examples/flowise/requirements.txt
```

Build a fixture from this repository, or point `KNOLO_MCP_CONFIG` at an
image you already pinned:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
```

Continuous integration starts `packages/mcp/bin/knolo-mcp.mjs` with Node
so the job does not depend on a registry fetch of Knolo. Set
`KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` for that path. The default
command is `npx` with `@knolo/mcp@0.2.5`.

Flowise itself is not installed by this repository. The importable
[`examples/flowise/flow.json`](../../examples/flowise/flow.json) and the
Custom MCP node value in
[`examples/flowise/mcp.json`](../../examples/flowise/mcp.json) carry the
same server config; the smoke fails if they drift apart. `npx` needs
Node on the Flowise host.

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md).
