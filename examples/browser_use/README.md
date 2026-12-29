# Check a plan description with Browser Use

A pricing page says a monthly plan has a 14-day refund window. Does the support
policy say that? The fixture says only “Monthly plans are available within 14
days.” This action gives the agent the exact sentence and a receipt it can cite.
The refund claim remains unsupported.

[Browser Use 1.x](https://github.com/browser-use/browser-use/blob/main/MIGRATING.md)
removed its built-in MCP client. This example registers one native
`@tools.action` and holds a local Knolo stdio session open for the agent run.

## Run the smoke test

From the repository root, use Node.js 20+, npm and a fresh Python 3.11+
environment. No API key, model, browser install or running service is needed.

```sh
npm ci --ignore-scripts
npm run build --workspace @knolo/core --workspace @knolo/mcp
python -m pip install -r examples/browser_use/requirements.txt
python examples/browser_use/smoke.py -v
```

Expect two tests and `OK`. Each test creates a temporary, pinned
`support-policy` image using the [existing two-chunk fixture](../google_adk_python/prepare-fixture.mjs).
It starts the workspace MCP server, then calls the registered Browser Use tool
through its argument schema and callable. No model response is simulated.

- `quote_plan(plan="annual")` and `quote_plan(plan="monthly")` return different
  objects. Each quote must match the fixture verbatim. The smoke checks the
  query and returned object against the on-disk receipt.
- Unknown plans and extra parameters fail validation before any query.
  A partial match, two matching chunks or a failed audit write must produce
  no quote, even after a successful call.

## Use the action in an agent

From this directory, pass the path to a trusted fixture config to the function
below. To create one, run `node ../google_adk_python/prepare-fixture.mjs` and
keep the printed path. This optional step uses your configured Browser Use
model and browser. The model can see the task, page and tool output.

```python
from pathlib import Path

from browser_use import Agent
from policy import policy_tools


async def check_monthly_copy(config: Path, page_url: str):
    async with policy_tools(config) as tools:
        agent = Agent(
            task=(
                f"Read the monthly offer on {page_url}. Call quote_plan for monthly. "
                "Compare the page to the exact quote and include its receipt ID. "
                "If the lookup fails, report that you could not check the offer."
            ),
            tools=tools,
        )
        return await agent.run()
```

The action takes only a plan name. The host maps it to a fixed query, so
page text and URLs never enter the Knolo search. It requests two hits to
detect ambiguity and requires a single full match. It links the hit to its
receipt, checks the image and state root with `knolo_verify`, then calls
`knolo_get` for that exact object and root.

The result is JSON with `plan`, `quote` and `source`. The source contains
`imageId`, `objectId`, `stateRoot` and `receiptId`. The receipt identifies
a retrieval. It cannot establish the truth of a policy or a customer's
eligibility. See the [receipt bundle guide](../../docs/guides/receipt-bundle.md)
for portable verification.
