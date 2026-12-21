# One Knolo excerpt with the Claude Agent SDK for Python

Use this when an application chooses the evidence before an agent runs.
The Python host verifies the requested image against an independently supplied
state root and searches only that image with a limit of one. It checks the
hit against the returned receipt metadata and prints the receipt ID and
exact read arguments. No Claude account is needed for this step.

## Offline smoke test

From this directory, in a Python 3.12 virtual environment:

```sh
python -m pip install 'mcp>=1.20,<2'
python -m unittest -v test_adapter
```

The test starts a synthetic MCP server over stdio and exercises the actual
client handshake, verify and search calls. It also tests inconsistent results
and calls the SDK hook directly with matching and widened reads. No Node build,
API key, model call or real image is needed for these tests.

## Use a real mount

Run `npm install` and `npm run build` at the repo root. Follow the
[local server instructions](../../packages/mcp/README.md) to configure a
trusted mount. Back in this directory, replace the example arguments:

```sh
python adapter.py /absolute/path/to/config.json my-image '<trusted-stateRoot>' 'retention'
```

Expect a JSON object containing `receiptId` and `read`. An invalid pin, no
hit, missing receipt or mismatched roots aborts before agent startup.
Matching metadata does not independently verify a portable receipt or
establish freshness. See the [receipt guide](../../docs/guides/receipt-bundle.md).

## Optional agent run

Install `claude-agent-sdk` in the same environment and configure authentication
for the SDK. Append `--agent` to the previous command **only** if the excerpt
and identifiers may be sent to Claude and you accept possible model charges.

The SDK starts a separate local Knolo process with the same absolute config
path. The PreToolUse hook permits only `mcp__knolo__knolo_get` with the exact
selected arguments, including both offsets. Repeating that read is allowed.
Built-in tools are disabled. Keep the mount policy restrictive and use a
trusted launcher and config. The hook is an application guard, not a sandbox.
The server still decides read access, and the model can fail to call the tool.
Treat the generated summary as unverified.
