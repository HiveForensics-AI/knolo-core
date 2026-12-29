# Choose a Knolo source from LLM

A repair shop has **two pickup cutoffs**. A customer can come to the counter
until 18:00. A van has to be booked by 16:30. A single search matches both.
Which rule should an agent use when the customer wants a courier?

This plugin adds two tools to [Simon Willison’s LLM](https://llm.datasette.io/en/stable/tools.html).
`Knolo_search` gives the model image names, match types and temporary references.
`Knolo_read` takes one of those references. It checks the recorded search,
then returns the selected excerpt, its byte range, image, object, state root
and receipt ID. Only this step sends evidence text back to the model.

## Run the offline check

Start at the repository root with Node.js 20 or newer and an activated,
fresh Python 3.11+ virtual environment. Installation needs access to npm
and PyPI. Once installed, the check runs locally without an API key.

```sh
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
python -m pip install ./examples/llm-tools-knolo
llm tools
python -I examples/llm-tools-knolo/smoke.py
```

Look for `Knolo_search` and `Knolo_read`, then `OK`. A scripted model
uses LLM’s real tool loop. It selects the courier hit and checks its text
and receipt against the files written in a temporary directory. The tests
also read the same object from two images in reverse order, swap receipts,
change the mounted image, and withdraw access between search and read.

## Try a tool-capable model

From the same directory, set the two absolute paths. Keep the built checkout
in place. The plugin runs [bridge.mjs](bridge.mjs) with Node for each call.

```sh
export KNOLO_LLM_BRIDGE="$PWD/examples/llm-tools-knolo/bridge.mjs"
export KNOLO_MCP_CONFIG="$(node examples/llm-tools-knolo/fixture.mjs)"
```

In PowerShell use

```powershell
$env:KNOLO_LLM_BRIDGE = (Resolve-Path examples/llm-tools-knolo/bridge.mjs).Path
$env:KNOLO_MCP_CONFIG = node examples/llm-tools-knolo/fixture.mjs
```

Pick a tool-capable model from `llm models`. Replace `MODEL_ID` below.
Use a local model to keep the whole exchange on your machine. A hosted model
receives tool results and may cost money. The example uses synthetic data.

When the question has a known source, name it in the command. This example
searches only the courier image. The model cannot widen that choice.

```sh
llm -m MODEL_ID -T 'Knolo("courier")' --no-log --td --ta "Search for pickup cutoff. Read the courier hit. Give the time, imageId and exact receiptId."
```

Approve the search, then check that the read asks for a reference starting
with `courier:` before approving it. Look for
`16:30`, `courier` and the `qr_…` value **from the read**. Compare the
answer with the displayed tool result. A receipt establishes what the
search returned. The model can still misquote it.

To compare all visible images, change `-T 'Knolo("courier")'` to
`-T Knolo`. Ask the model to read both hits and give each cutoff with its
own receipt ID. `--ta` prompts for approval in an interactive terminal.
`--td` prints the tool calls and results, including selected text.

## Use your own images

Point `KNOLO_MCP_CONFIG` at a trusted, static [Knolo config](../../packages/mcp/README.md).
The bridge uses the local service behind the MCP server. It opens no port
and declines configurations with `autoRebuild`. Search records the query
in the configured audit directory even with LLM logging disabled.

- Each visible image contributes up to three hits, subject to `maxHits`.
  A partial match may contain only some of the query terms.
- References belong to one toolbox instance. If a chat resumes in a new
  process, search again. The model never supplies file paths or raw object IDs.
- Read verifies the individual receipt, checks the image, root and object,
  and asks the current policy for the recorded span. A missing receipt,
  changed pin, revoked access or shortened excerpt produces an error.
