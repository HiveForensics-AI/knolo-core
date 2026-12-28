# DeepEval pinned reads

Can a correct quotation come from the wrong release? The smoke mounts two
versions of an export manual. The preview limit changes from 40 rows to 80.
The date rule has the same text and object ID in both versions. Using the old
read after a current search would pass a text comparison.

Run from the checkout root with Node 20+ and a Python 3.12 virtual environment.

```sh
npm ci
npm run build
python -m pip install -r examples/deepeval/requirements.txt
python -X utf8 examples/deepeval/smoke.py
```

The last command runs offline. It starts the checkout's MCP server twice,
replays four redacted search receipts with the CLI and evaluates native
DeepEval test cases. It runs in a temporary directory with an isolated home,
no inherited model credentials, dotenv loading disabled and telemetry off.

Look for this final line after DeepEval's two live results.

```text
Passed 2 live cases, one historical control and 9 expected rejections.
```

The historical trace passes when pinned to its own release. The negative
controls mix the captured calls, change the question or change the answer.
The images and receipt files stay intact.

See [the integration guide](../../docs/integrations/deepeval.md) to use the
[metric](metric.py) with your own recorded tool calls.
