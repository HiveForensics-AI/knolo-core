# Share a policy search from Strands Agents

A support agent needs to show a reviewer where the 30-day refund window
came from. The reviewer can replay the search after the server stops, without
the support agent's session, audit directory or credentials.

**If the question is private, keep the receipt local.** `--redact` removes
the caller and record digest. The question, search terms, principal, policy
and the contents of the image still need review.

## Run the demo

Use Node 20+ and a Python 3.12 virtual environment. Install dependencies from
the repository root.

```sh
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
python -m pip install -r examples/strands/requirements.txt
```

The following commands run offline. They need no model, cloud account or key.

```sh
python -B examples/strands/smoke.py
python -B examples/strands/test_smoke.py -v
```

1. Strands loads [mcp.json](mcp.json) with the workspace binary in place of
   `npx`. It starts a real stdio server for the [pinned V5 demo](../glama/README.md).
   The search for `enterprise refunds` returns a hit. The client reads the
   object at the same state root and checks the 30-day passage.
2. The local CLI exports the original and caller-redacted receipts. The sender
   checks that both synthetic caller values disappeared and that the query
   and terms match the approved public example.
3. The server closes and the sender's temporary directory is removed. In a
   separate directory the recipient runs `receipt verify` and `receipt cite`.
   The script hashes the received bundle and compares the citation with it.

Look for `"redactedCaller": true`, `"integrity": "record-and-replay"` and
`"decision": "allow"`. The receipt id and bundle digest vary per search.
Both temporary directories are removed on exit.

## Inspect the two files

Pass `--out` with a **new** directory name to keep the public pair. From the
repository root, replay the pair independently.

```sh
python -B examples/strands/smoke.py --out public-demo
node packages/cli/bin/knolo.mjs receipt verify public-demo/query.receipt.json --pack public-demo/demo.v5
node packages/cli/bin/knolo.mjs receipt cite public-demo/query.receipt.json --pack public-demo/demo.v5
```

The tests change one pack byte, replace the question, block the audit write
and try a private query that still verifies. See the
[Strands integration guide](../../docs/integrations/strands.md) to use your
own mount and decide what can leave the machine.

## License

Apache-2.0
