# Catch a lost answer in a LangSmith evaluation

A lending desk moves from one Knowledge Image to another. Both versions score
3/4. A query for the tripod now works. A query for the projector just broke.

| Question                  | Before | After |
| ------------------------- | -----: | ----: |
| projector                 |      1 |     0 |
| tripod                    |      0 |     1 |
| headphones                |      1 |     1 |
| telescope (expected miss) |      1 |     1 |

## Run locally

Use Node.js 22.13 or newer and an active Python 3.12 virtual environment.
From the checkout root, install and build once.

```sh
npm ci --ignore-scripts
npm run build --workspace @knolo/core --workspace @knolo/mcp
python -m pip install -r examples/langsmith/requirements.txt
```

Then run the smoke and its controls. They need no model, account, API key or network.

```sh
python examples/langsmith/smoke.py
python -m unittest discover -s examples/langsmith -p test_trial.py
```

The smoke creates both images, the policy and the audit directory under a temporary
directory. It checks the table and replays all eight receipts before cleaning up.
The SDK may print a beta warning for `upload_runs=False`.

Run `python examples/langsmith/smoke.py --gate` to see the release check
deliberately exit 1. It names the lost query and shows both receipt IDs.
An incomplete evaluation exits 2. To try your own mounts, see the
[host guide](../../docs/integrations/langsmith.md).

[trial.py](trial.py) uses LangSmith's local `aevaluate` with two orders of the
same examples. [bridge.mjs](bridge.mjs) uses the workspace CLI receipt exporter
and Core verifier after MCP disconnects. The verifier checks integrity.
The expected excerpts determine the scores.
