# Llama Stack

This example connects a Llama Stack agent to the published Knolo MCP server.
Llama Stack's MCP toolgroup provider accepts an HTTP/SSE endpoint, while
`@knolo/mcp` is a local stdio server. Supergateway bridges those transports;
Knolo itself remains local-first and does not open an HTTP listener.

The bridge is a separate process. Bind it to loopback when Llama Stack runs on
the same host. Do not expose the unauthenticated example endpoint to a network.
For a remote deployment, put the bridge behind an authenticated, TLS-protected
network boundary and configure the matching Llama Stack provider credentials.

## Requirements

- Node.js 20 or newer
- Python 3.12 or newer
- A running Llama Stack server with the `model-context-protocol` toolgroup
  provider enabled
- A model registered with that Llama Stack server for the agent example

Install the Python dependencies:

```bash
python -m pip install -r examples/llama-stack/requirements.txt
```

Build a fixture image and MCP config from the repository root:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
```

The fixture contains synthetic refund-policy text only. It does not use private
memory, transcripts, credentials, or a hosted vector database.

## Start the stdio-to-SSE bridge

In a separate terminal, from the repository root:

```bash
npx -y supergateway@3.3.2 --port 8002 --stdio "node packages/mcp/bin/knolo-mcp.mjs --config $KNOLO_MCP_CONFIG"
```

Keep the bridge bound to localhost. It exposes the MCP server through
`http://127.0.0.1:8002/sse`; it does not change the Knolo server into a
network listener.

## Register Knolo with Llama Stack

Set the Llama Stack endpoint and register the toolgroup:

```bash
export LLAMA_STACK_BASE_URL="http://127.0.0.1:8321"
export KNOLO_MCP_SSE_URL="http://127.0.0.1:8002/sse"
python examples/llama-stack/register.py
```

The registration is persisted by the Llama Stack server. Run it once after
starting the stack and bridge, or again if the endpoint changes.

## Run the agent

Set `LLAMA_STACK_MODEL` to a model identifier already registered with your
Llama Stack server:

```bash
export LLAMA_STACK_MODEL="your-registered-model-id"
python examples/llama-stack/agent.py
```

The agent is configured with the `mcp::knolo` toolgroup. Ask a question that
can be answered by the mounted fixture, such as `What is the enterprise
refund window?`. The host owns the model and the conversation. Knolo only
returns retrieved evidence and a query receipt.

## Model-free transport smoke

With the bridge running, in another terminal:

```bash
KNOLO_MCP_SSE_URL=http://127.0.0.1:8002/sse python examples/llama-stack/smoke.py
```

Run the registration argument unit tests without a Llama Stack server:

```bash
python -m unittest discover -s examples/llama-stack/tests -v
```
```

The smoke initializes the SSE MCP session, checks that the four read-only
Knolo tools are present, searches the fixture, and checks the hit, state root,
and receipt id. It does not call a model or the Llama Stack agent API.

A receipt is an integrity check. It does not mean a claim is proven.
`SATISFIED` means declared evidence requirements were met; it is not a
truth verdict.

## License

Apache-2.0
