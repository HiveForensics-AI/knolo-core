# Test Knolo retrieval with Pydantic Evals

A search for `refunds overnight` finds the annual refund policy, even though
that policy never mentions overnight processing. An excerpt-only test would
miss the difference between that partial match and `enterprise refunds`.
This [Pydantic Evals](https://ai.pydantic.dev/evals/) dataset checks match
mode, returned text and receipt evidence separately.

## Run from the repository root

Use Node.js 20+ and a fresh Python 3.12 virtual environment.

```sh
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
python -m pip install -r examples/pydantic_evals/requirements.txt
python examples/pydantic_evals/smoke.py
```

The last command runs offline. It creates the shared
[support fixture](../google_adk_python/prepare-fixture.mjs) in a temporary
directory, starts the repository's MCP binary via FastMCP over stdio, and
removes the fixture and audit records on exit. No model or API key is needed.

| Query                | Match     | Expected excerpts         |
| -------------------- | --------- | ------------------------- |
| `enterprise refunds` | `all`     | Annual policy             |
| `refunds overnight`  | `partial` | Annual policy             |
| `refunds OR monthly` | `any`     | Both policies             |
| `shipping`           | `none`    | Empty list with a receipt |

## Reuse the evaluation

Add a `case` in [smoke.py](smoke.py) to pin expected behaviour for another
query. Each case targets one image. The excerpt check ignores order but
preserves duplicates. To evaluate another host, pass an async function that
accepts the case's search arguments and returns the structured search result
to `dataset(config).evaluate(...)`. Use the same trusted pinned config and
local audit directory as the search. The policy must permit query and read.

[verify.mjs](verify.mjs) reopens the mount for each case and calls Knolo's
`verifyReceipt`. It compares the query, limit, image, roots and ranges to
the host response, then reads each excerpt back from the pinned image.
This checks the retrieval record. The truth of a claim still needs review.

Expect all four cases to pass, then two negative controls to reject a
different query and a changed excerpt. The script exits nonzero on any
failed assertion, including task or evaluator errors.
