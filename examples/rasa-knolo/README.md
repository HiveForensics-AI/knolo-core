# Rasa custom action for pinned Knolo knowledge

This example connects a Rasa SDK custom action to the local Knolo MCP server.
The action searches the latest user message, returns matching excerpts and
includes the search receipt ID. A receipt records retrieval integrity and
does not establish that an excerpt is true. The server enforces the image's
policy and audit requirements.

## Offline smoke test

Use Node.js 22.13+ and Python 3.12. From this directory, install the pinned
dependencies and run the tests.

```sh
npm ci --ignore-scripts --no-audit --no-fund
python -m venv .venv
# Activate .venv for your shell first.
python -m pip install -r requirements.txt
python -m unittest -v test_actions
```

The test builds a temporary two-chunk image and runs the real Rasa action
executor against the local MCP server. It checks a matching query, no match,
an oversized query, missing configuration, and an unavailable audit directory.
No model or API key is needed.

## Connect an action server

Build a fixture, then set `KNOLO_MCP_CONFIG` to the absolute path printed by
the command.

```sh
node prepare-fixture.mjs .fixture
export KNOLO_MCP_CONFIG="$(pwd)/.fixture/knolo-mcp.json"
python -m rasa_sdk --actions actions --port 5055
```

In a Rasa assistant, register `action_search_knolo` in the domain and point
the action endpoint to the server as shown in the accompanying YAML files.
Add a rule or story that invokes the action for the desired intent. On Windows,
set the environment variable with `$env:KNOLO_MCP_CONFIG` in PowerShell.
For production, configure an approved image, its pin and a writable audit
directory in the MCP configuration. Keep private images and audit logs out of
source control.
