# AutoGen Python reader

This example addresses [#304](https://github.com/HiveForensics-AI/knolo-core/issues/304).
An AutoGen `AssistantAgent` searches, reads and verifies a pinned Knolo V5
Knowledge Image through one local stdio `McpWorkbench`. Knolo owns pin checks,
policy enforcement and standard query receipts. The host owns the model client.
The example does not implement a second runtime or receipt format.

This example supports Microsoft AutoGen 0.7.5. AG2 is a separate framework and
is not tested here. The Python dependencies are pinned in `requirements.txt`;
MCP 1.30.0 is required because AutoGen 0.7.5 imports APIs removed in MCP 2.
The default server is the published `@knolo/mcp@0.2.6`.

## Run the tests

Use Node.js 20+ and a Python 3.11+ virtual environment. From the repository root:

```bash
npm ci --workspace @knolo/core --workspace @knolo/tools --workspace @knolo/mcp
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r examples/autogen/requirements.txt
python -m unittest discover -s examples/autogen -v

fixture_dir="$(mktemp -d)"
trap 'rm -rf "$fixture_dir"' EXIT
export KNOLO_MCP_CONFIG="$(node examples/google_adk_python/prepare-fixture.mjs "$fixture_dir")"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
python examples/autogen/smoke.py
```

The shell commands above use Bash. The smoke reuses the Google ADK synthetic
fixture: two public sample passages, a matching deny-default policy, and a
config with absolute paths, image SHA-256 and stateRoot pins. It creates its
own temporary audit directory and failure configs, then removes them. Use this
fixture for the smoke, not a config containing private data or rebuild hooks.

The smoke checks:

- Exactly four reader tools and the mounted image's status.
- Search, get and verify, bound to the config's imageId, stateRoot and byte hash.
- Standard `openclaw-knolo-query-v1` receipt persistence, caller/session identity,
  query, result roots and the returned object range.
- A real `AssistantAgent` executing search → get → verify, with a deterministic
  `ReplayChatCompletionClient`; every tool result is checked against the image.
- Separate invalid SHA-256 and stateRoot pins rejected before stdio serves tools.
- `AUDIT_UNAVAILABLE`, query/read `ACCESS_DENIED`, `NOT_FOUND`,
  `STATE_ROOT_MISMATCH`, and an empty search.

The policy-denial case changes the principal to one not granted access by the
fixture's policy. The policy file still matches the image's policy root.
Errors must carry the expected code and return no evidence content.

The replay schedules tool calls; it does not test a model's reasoning or citation
compliance. Receipt checks establish persistence and association, not full receipt
verification. For portable verification, use the existing
[receipt bundle workflow](../../docs/guides/receipt-bundle.md).
An integrity check does not establish that a passage is true.

After dependencies and builds are installed, the local-server test execution
requires neither registry access nor a model API or API key. CI runs the config
suite and the complete smoke against the local build on Python 3.12.

## Check the published server

With the same synthetic fixture and Python environment, remove the command
overrides and rerun:

```bash
repo_root="$(pwd)"
(
  cd "$fixture_dir"
  unset KNOLO_MCP_COMMAND KNOLO_MCP_ARGS
  python "$repo_root/examples/autogen/smoke.py"
)
```

This starts `npx -y @knolo/mcp@0.2.6 --config "$KNOLO_MCP_CONFIG"`, which may
download npm packages. Running outside the checkout prevents npx from choosing
the local workspace executable. This is a separate compatibility check; a local-build
CI pass alone does not validate the published package.

## Use a host model

Set `KNOLO_MCP_CONFIG` to a trusted absolute config path. The
[MCP configuration guide](../../packages/mcp/README.md#config) documents required
mount fields, policies and limits. Only the four-tool reader configuration is
accepted; mounts enabling KAR or KITE add tools and are rejected by this example.
Use a trusted server command and argument vector; no shell interprets the args.

From `examples/autogen`, inside your host's async function:

```python
from autogen_ext.tools.mcp import McpWorkbench
from agent import build_agent, server_params

async with McpWorkbench(server_params()) as workbench:
    reader = await build_agent(host_model_client, workbench)
    result = await reader.run(task="Find the enterprise refund policy.")
```

Keep the workbench open for the entire agent run. Close the host's model client
when its owner is finished with it. The model client controls API credentials,
costs and data handling. `build_agent` allows up to four tool iterations so a
search/get/verify chain can be followed by a text response.

See the [integration guide](../../docs/integrations/autogen.md).

## License

Apache-2.0
