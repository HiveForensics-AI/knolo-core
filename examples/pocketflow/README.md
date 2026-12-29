# Route a PocketFlow request using a replayed Knolo receipt

A support workflow needs to distinguish two policies. The annual plan has a
30-day refund window. The other record mentions 14 days for a monthly plan.
Returning only the top hit for `available` would hide that ambiguity.

[flow.py](flow.py) is a [PocketFlow](https://github.com/The-Pocket/PocketFlow)
`AsyncFlow` with two nodes. Search asks for two matches over stdio. It passes
only the normalized query and receipt ID to Replay. Replay uses the local
Knolo CLI to export a caller-redacted receipt and run `receipt cite` against
the pinned image. The action comes from the replayed record.

| Query in the fixture | Action | Reason |
| --- | --- | --- |
| `enterprise refunds` | `cite` | One returned span and one full match |
| `available` | `clarify` | Both plans match |
| `enterprise zzunlisted` | `clarify` | Even a single partial match needs clarification |
| `zzunlisted` | `no_match` | No returned spans |

## Try it locally

Use Node.js 22.13+ and Python 3.12. From the repository root, install
dependencies once. Skip the first two commands if the checkout is built.

```sh
npm ci --ignore-scripts
npm run build
python3.12 -m venv .venv-pocketflow
. .venv-pocketflow/bin/activate
python -m pip install -r examples/pocketflow/requirements.txt
python examples/pocketflow/smoke.py
```

The five tests run offline with no model or key. Each creates a temporary
directory using the existing [support fixture](../google_adk_python/prepare-fixture.mjs).
The tests exercise a parent flow with all three branches, a changed image,
the wrong query or pin, an unwritable audit directory and a server that caps
results at one. The last case must raise an error because the flow cannot
tell whether a second record matches.

## Attach the subflow

Run this snippet from the repository root with the same environment active.

```sh
python - <<'PY'
import asyncio
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, "examples/pocketflow")
from flow import connect

async def main():
    with tempfile.TemporaryDirectory() as scratch:
        config = subprocess.check_output(
            ["node", "examples/google_adk_python/prepare-fixture.mjs", scratch],
            text=True,
        ).strip()
        async with connect(Path(config)) as lookup:
            shared = {}
            for query in ("enterprise refunds", "available", "zzunlisted"):
                shared["query"] = query
                action = await lookup.run_async(shared)
                print(action, shared.get("citation", {}).get("span"))

asyncio.run(main())
PY
```

To attach other nodes, use `lookup - "cite" >> handoff` and the corresponding
`clarify` and `no_match` transitions in a parent flow. Run the parent inside
the connection context. [smoke.py](smoke.py) shows that composition.

- Use a trusted, fixed, single-mount config with absolute local paths, an
  explicit SHA-256, state root and principal. Keep its audit directory
  private. The example uses this checkout's MCP server and CLI.
- Use a separate store per concurrent request. Sequential reuse clears
  `citation` before each search. Only `cite` sets it, with a receipt ID,
  object byte span and the CLI's bundle and pack reference. No excerpt goes
  into the shared store. Tool and verification failures propagate to the host.
- The exported file is temporary. Caller redaction still leaves query text in
  the bundle. The original audit record remains in the configured directory
  until the host cleans it up. The example deletes its whole fixture on exit.
- A receipt checks integrity and replay. A single full match cannot establish
  that a policy is current, true or applicable to a real customer.
