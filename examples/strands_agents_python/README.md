# Strands Agents with Knolo in Python

The Python Strands `MCPClient` launches Knolo over stdio. The smoke test
discovers tools, searches the pinned fixture and checks the image root
without calling a model. The agent example requires a configured model
provider and may incur charges.

## Run the local smoke test

Use Python 3.11+ and Node.js 22+. From the repository root, create a Python
virtual environment and install the dependencies:

```bash
python3 -m venv .venv-strands
. .venv-strands/bin/activate
python -m pip install -r examples/strands_agents_python/requirements.txt
npm ci --prefix examples/strands_agents_js
config="$(node examples/strands_agents_js/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config" KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="$(node -p 'JSON.stringify([process.cwd()+"/examples/strands_agents_js/node_modules/@knolo/mcp/bin/knolo-mcp.mjs"])')"
python examples/strands_agents_python/smoke.py
```

The [TypeScript example](../strands_agents_js/README.md) explains the fixture,
pin, policy, audit directory, and portable receipt export and verification.
For an existing config, use its absolute path in `KNOLO_MCP_CONFIG`. Unset
`KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` to launch the published
`@knolo/mcp@0.2.6` via npx. Run `python examples/strands_agents_python/agent.py`
only after configuring a model provider.

## License

Apache-2.0
