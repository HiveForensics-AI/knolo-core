# Policy lookups in a Magentic chat

A customer asks whether annual and monthly plans have the same refund window.
The two passages mention different deadlines. This example pairs each call
in one parallel [Magentic](https://magentic.dev/chat/) turn with its own
Knolo query receipt, even when two calls use identical arguments.

## Run the smoke

Use Python 3.11 or newer in a fresh virtual environment and Node.js 20 or
newer. Run these commands from the repository root. Skip `npm ci` if you
have already installed the workspace dependencies.

```sh
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
python -m pip install -r examples/magentic/requirements.txt
python examples/magentic/smoke.py
```

After installation and building, the last command runs offline. A scripted
chat model chooses the calls. Magentic executes them through one local stdio
session with the real Knolo MCP server. No API key or model service is needed.

```text
7 parallel calls, 3 excerpts, 4 abstentions, all receipts paired.
Rejected a mismatched state root.
Replayed 7 query receipts.
```

The [fixture builder](../google_adk_python/prepare-fixture.mjs) writes a
two-passage image and policy into a temporary directory. The smoke checks
the following decisions before removing that directory.

| Query                 | Expected result                                       |
| --------------------- | ----------------------------------------------------- |
| `enterprise refunds`  | Annual plan, 30 days                                  |
| `monthly plans` twice | Monthly plan, 14 days, two distinct receipt IDs       |
| `enterprise monthly`  | Partial match across two different passages, no quote |
| `annual OR monthly`   | Any-term match, no quote                              |
| `lifetime warranty`   | No hits, no quote                                     |
| `available`           | Two matching passages, no quote                       |

The final replay checks the seven receipts from the chat turn against the
pinned image. A receipt checks retrieval integrity. It cannot establish that
the policy is true or that an answer is correct.

See the [integration guide](../../docs/integrations/magentic.md) to use the
adapter with a host-selected mount.

## License

Apache-2.0
