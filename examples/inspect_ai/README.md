# Inspect AI · Is the best hit good enough?

An agent searches for `enterprise shipping`. It finds a paragraph offering a 30-day refund window. The receipt verifies. Should the agent quote that paragraph?

This [Inspect AI](https://inspect.aisi.org.uk/tools-mcp.html) task measures two retrieval policies against the same two public notes. It isolates retrieval from generation. Inspect records an ordinary tool turn, and the scorer replays the receipt before checking the response against the dataset.

| Sample  | Query               | Search match | First hit              | Require all terms |
| ------- | ------------------- | ------------ | ---------------------- | ----------------- |
| annual  | enterprise refunds  | all          | Refunds, 30 days       | Refunds, 30 days  |
| monthly | monthly plans       | all          | Plans, 14 days         | Plans, 14 days    |
| partial | enterprise shipping | partial      | Wrongly quotes refunds | Abstains          |
| miss    | weekend shipping    | none         | Abstains               | Abstains          |

These are fixture expectations. An all-term match alone cannot establish relevance for a general corpus. A receipt checks retrieval integrity. It does not prove an answer.

## Run locally

From the repository root with Node 20 and Python 3.12 in a fresh virtual environment, install the dependencies and build the workspace server.

```sh
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
python -m pip install -r examples/inspect_ai/requirements.txt
python examples/inspect_ai/smoke.py
```

After installation and build, the smoke runs offline. It uses Inspect's built-in mock model because the evaluation harness requires a model name. The solver never calls a model. No API key, running server or Hub account is needed. Inspect can load a parent `.env` file. Use a clean directory with an empty `.env` for an isolated run.

The [smoke](smoke.py) creates the shared [two-note fixture](../google_adk_python/prepare-fixture.mjs) in a temporary directory with spaces in its name. It runs two concurrent samples at a time and checks both scores, **3/4** and **4/4**. It also checks that a swapped query, edited excerpt, missing receipt on a miss, wrong image pin and unavailable audit directory cannot earn credit. The temporary fixture, local audit and evaluation logs are removed on exit.

## Keep a run for inspection

Use a fresh fixture directory. Keep the audit with the image if you plan to replay the receipts.

```sh
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
inspect eval examples/inspect_ai/knolo_eval.py@support_policy \
  --model mockllm/model -T "config=$config" -T require_all=false
inspect eval examples/inspect_ai/knolo_eval.py@support_policy \
  --model mockllm/model -T "config=$config"
```

Compare the `partial` sample in the two logs. Both show a real `knolo_search` call, the same object and a replayed receipt. Only the response policy changes. Inspect logs include input and tool text. Use the public fixture when sharing a run.

## How the score is built

- [The solver](knolo_eval.py) uses Inspect's stdio transport and exposes only `knolo_search`. It requests one hit on the `support-policy` mount. A tool failure stops the sample. An ordinary miss has its own receipt.
- [The replay check](replay.mjs) loads the original audit record through the workspace CLI's [receipt export](../../docs/guides/receipt-bundle.md) implementation. It checks the principal and both pins, replays the query, and compares the returned byte range to the recorded tool excerpt. It keeps the unredacted bundle in memory.
- The scorer compares the solver's response with the expected text. The score metadata keeps the match mode, receipt ID, state root, object ID and integrity mode. The dataset defines when abstention is correct.

This example uses the workspace copy of `@knolo/mcp@0.2.4` and the current V5 verifier. It adds no tools to Knolo and needs no graph mount.
