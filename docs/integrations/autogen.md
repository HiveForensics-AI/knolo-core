# AutoGen

AutoGen can call the published Knolo MCP server over stdio through
`McpWorkbench`. The Python example is
[`examples/autogen`](../../examples/autogen/README.md). Knolo does not
call a model and does not read an API key. An agent run belongs to the
host.

```bash
npx -y @knolo/mcp@0.2.4 --config /absolute/knolo-mcp.json
```

`@knolo/mcp@0.2.4` is the npm release. A mount without a `kar` block
exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`.
A mount with a `kar` block also exposes `knolo_kar_evaluate`,
`knolo_kar_verify`, and `knolo_cortex_verify`. Pins, policy, and the
audit directory stay in the config file. Tool arguments cannot set the
caller.

## What a search returns

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it
returns hits. Each hit carries an object id and the image state root.
The offline smoke lists the four tools and runs one search for
`enterprise refunds` against a fixture image. Each kept term is a whole
word. Unquoted stopwords and terms shorter than 3 characters are dropped.
The smoke does not call a model. It also points the server at an
unwritable audit directory and checks that `knolo_search` returns
`AUDIT_UNAVAILABLE`.

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy
root.

`SATISFIED` from `knolo_kar_evaluate` means the evidence requirements in
the plan were met. It does not mean a claim is proven.

The server does not download images, write knowledge, or call a model.

## Python

Python 3.11 or newer, `autogen-core` 0.7.5, `autogen-ext[mcp]` 0.7.5,
and `mcp` 1.30.0:

```bash
python -m pip install -r examples/autogen/requirements.txt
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
command is `npx` with `@knolo/mcp@0.2.4`. The smoke runs on Python 3.12.
The Node half of that job stays on Node 20.

`McpWorkbench` takes `StdioServerParams`, so the config path is one
argument. `list_tools` returns the server's tool definitions; the smoke
reads their `name` fields. `call_tool` returns a result whose `to_text()`
carries the tool's JSON body, and whose `is_error` stays false for a
search the audit directory rejects — the `AUDIT_UNAVAILABLE` code is in
the body. The smoke does not construct an `AssistantAgent` or a model
client. AG2 agents can consume the same stdio server through their own
MCP client; this repository does not publish an AutoGen or AG2 toolkit.
The workbench is the integration.

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md).
