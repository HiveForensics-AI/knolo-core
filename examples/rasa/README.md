# Rasa custom action

This example connects a Rasa SDK action server to a pinned Knolo V5 image
through the local `@knolo/mcp` stdio server. The action searches the latest
user message, returns up to three excerpts with object IDs and a query receipt,
and gives a retry message when the server is unavailable. It does not call a
language model or write to the image. A receipt verifies the query record, not
the truth of the excerpt.

## Run the offline checks

From the repository root, using Python 3.11 or 3.12 and Node.js 20 or newer

```sh
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
python -m pip install -r examples/rasa/requirements.txt
python -m unittest discover -s examples/rasa -v
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
python examples/rasa/smoke.py
```

The smoke registers the action with the real Rasa SDK executor and queries a
synthetic fixture through the real MCP process. It checks the excerpt and
receipt. The fixture generator prints an absolute config path and writes its
image and audit files in a temporary directory.

## Connect to a Rasa assistant

Set `KNOLO_MCP_CONFIG` to the absolute path of your own approved config.
The default command is `npx -y @knolo/mcp@0.2.6`; override it with
`KNOLO_MCP_COMMAND` and a JSON string array in `KNOLO_MCP_ARGS` if using a
local installation. Arguments are passed separately without a shell.

From this directory, start the action server

```sh
python -m rasa_sdk --actions actions --port 5055
```

Point the assistant's `endpoints.yml` to the action server

```yaml
action_endpoint:
  url: "http://localhost:5055/webhook"
```

Register the action in the assistant's `domain.yml`

```yaml
actions:
  - action_knolo_search
```

Call `action_knolo_search` from a rule or story for the intent that should
search your knowledge. The action uses the latest message as the query. Choose
an appropriate policy and access controls for your own image and action server.
The example does not ship a trained Rasa assistant or host a public endpoint.
