# Semantic Kernel (Python)

[Semantic Kernel](https://learn.microsoft.com/en-us/semantic-kernel/overview/)
can mount the published Knolo MCP server as a plugin over stdio with
`MCPStdioPlugin`. No model call is needed for the smoke test, and the server
never calls a model itself. The host owns the model.

## Files

- [`agent.py`](agent.py): builds the `MCPStdioPlugin` that spawns the
  workspace `@knolo/mcp` stdio server (`packages/mcp/bin/knolo-mcp.mjs`)
  with `--config $KNOLO_MCP_CONFIG`.
- [`smoke.py`](smoke.py): offline smoke test. It adds the plugin to a
  `Kernel`, lists the tools, runs `knolo_status` and `knolo_search` with a
  `qr_` receipt written to the audit directory, and checks both fail-closed
  paths: an unwritable audit directory returns `AUDIT_UNAVAILABLE`, and a
  missing config fails closed before the session initializes.
- [`requirements.txt`](requirements.txt): pins `semantic-kernel==1.48.0`.

## Run

From the repository root, after building `@knolo/core` and `@knolo/mcp` and
installing the requirements into a Python 3.12 environment:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
python -m pip install -r examples/semantic_kernel_python/requirements.txt
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
python examples/semantic_kernel_python/smoke.py
```

The same steps run in CI as the `semantic-kernel-smoke` job.

## Wiring it into an agent

```python
from semantic_kernel import Kernel
from semantic_kernel.connectors.mcp import MCPStdioPlugin

async with MCPStdioPlugin(
    name="knolo",
    description="Read-only search over a pinned local Knolo Knowledge Image.",
    command="npx",
    args=["-y", "@knolo/mcp@0.2.6", "--config", "/absolute/knolo-mcp.json"],
) as knolo:
    kernel = Kernel()
    kernel.add_plugin(knolo)
    result = await kernel.invoke(
        function_name="knolo_search", plugin_name="knolo",
        query="refund policy", limit=3,
    )
```

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP
config that points at a pinned local Knowledge Image. A missing or relative
path fails closed. `npx` and Node 20+ must be on the `PATH` the kernel uses.

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins,
policy, and the audit directory stay in the config file. Tool arguments cannot
set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. Each hit carries an object id and the image state root.

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root.

The server does not download images, write knowledge, or call a model. An
unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.
