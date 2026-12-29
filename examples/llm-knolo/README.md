# Knolo fragments for the LLM CLI

This [LLM plugin](https://llm.datasette.io/) registers a `knolo:` fragment
loader. It starts the local Knolo MCP server over stdio to look up evidence
before a prompt. It exposes no model-callable tools. Each match becomes an
LLM fragment carrying the excerpt, image ID, object ID, state root and receipt
ID. The source label points to the receipt and object without using local
filesystem paths.

## Install and verify

Use Node.js 20+ and a fresh Python 3.11 environment. From the repository root,
install the workspace dependencies if needed, then run:

```sh
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
python -m pip install ./examples/llm-knolo
llm fragments loaders
python examples/llm-knolo/smoke.py
```

The [smoke test](smoke.py) loads the installed plugin through LLM's entry
point, uses the [support fixture](../google_adk_python/prepare-fixture.mjs),
retrieves enterprise refund terms, and checks their receipt against the
temporary audit directory. Empty queries, missing matches and relative
configuration paths are rejected. No model or API key is needed.

## Use a local image

Choose a pinned image and audit directory using the
[server configuration guide](../../packages/mcp/README.md). In a POSIX shell
at the repository root, point the plugin at the local server and your config:

```sh
export KNOLO_MCP_BIN="$PWD/packages/mcp/bin/knolo-mcp.mjs"
export KNOLO_MCP_CONFIG=/absolute/path/to/knolo-mcp.json
```

First preview what would enter the prompt, without contacting a model:

```sh
python -c "import llm; print(*llm.get_fragment_loaders()['knolo']('enterprise refunds'), sep='\\n')"
```

Only if your chosen model can receive the retrieved content, ask LLM to use
the fragments. The command uses your configured default model, which may
be remote and may incur charges.

```sh
llm --no-log -f 'knolo:enterprise refunds' 'Summarize the refund window. Cite the object ID.'
```

`--no-log` controls LLM's prompt log. Knolo still writes local audit receipts.
A receipt checks integrity, not whether the content is correct. This example
targets the synchronous CLI. It requires an absolute local server path and
never installs a server on demand.

Apache-2.0
