# DSPy with Knolo

Expose the local Knolo read-only MCP tools to DSPy. The smoke test calls
DSPy’s actual MCP adapter, searches a pinned example policy and verifies its
image root. It does not call a language model or require an API key.

## Local smoke test

Use Python 3.11+ and Node.js 22+. From the repository root:

```bash
python3 -m venv .venv-dspy
. .venv-dspy/bin/activate
python -m pip install -r examples/dspy/requirements.txt
npm ci --prefix examples/dspy
export KNOLO_MCP_CONFIG="$(node examples/dspy/prepare-fixture.mjs)"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="$(node -p 'JSON.stringify([process.cwd()+"/examples/dspy/node_modules/@knolo/mcp/bin/knolo-mcp.mjs"])')"
python -m unittest discover -s examples/dspy -v
python examples/dspy/smoke.py
```

The output lists the four read-only tools, a receipt ID and
`"imageVerified": true`. The generated fixture is in a temporary directory.
For an existing installation, set `KNOLO_MCP_CONFIG` to the absolute path
to its config. If the command and arguments are unset, the bridge uses
`npx -y @knolo/mcp@0.2.6`.

## Optional model-backed agent

Configure a DSPy-supported model and its provider credentials in your own
environment, then run `DSPY_MODEL=<provider/model> python examples/dspy/agent.py`.
This can incur provider charges. The agent uses an asynchronous ReAct loop
while the MCP session remains open. Only the four listed read-only tools are
exposed. Discovery follows pagination and fails if a required tool is missing
or duplicated. The smoke test above does not validate model quality.

The fixture contains synthetic support policies. Receipt verification checks
the pinned image, not the truth of the policy. See
[receipt verification](../../docs/guides/receipt-bundle.md) for more detail.

## License

Apache-2.0, as in the parent repository.

To exercise the ReAct loop without a provider, run
`python examples/dspy/agent_smoke.py` with the same environment as the smoke
test. A scripted DSPy model selects the real search and verification tools. The test
checks the returned state roots match and the answer cites the image ID. It
checks the integration and does not measure model reasoning quality.
