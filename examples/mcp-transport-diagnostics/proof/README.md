# Recorded output

Every file here was written by a script in this example. None was edited by
hand.

| File                           | Written by                  | Shows                                                                          |
| ------------------------------ | --------------------------- | ------------------------------------------------------------------------------ |
| `receipts/search.receipt.json` | `scripts/prove.mjs --write` | The exported bundle for one `knolo_search`, caller redacted                    |
| `verify-output.json`           | `scripts/prove.mjs --write` | `knolo receipt verify`: receipt id, SHA-256, `stateRoot`, `ok: true`           |
| `cite-output.json`             | `scripts/prove.mjs --write` | `knolo receipt cite`: bundle digest and pack pin                               |
| `rejections.json`              | `scripts/prove.mjs --write` | Exit code and message for a changed image, a wrong digest, and an edited query |
| `observations.json`            | `lab/run.mjs --write`       | What the TypeScript client saw for each injected fault                         |
| `observations.python.json`     | `python/observe.py --write` | What the Python client saw for the stdio and tool faults                       |

Check the receipt from the repository root:

```bash
IMAGE=examples/mcp-transport-diagnostics/pack/files.v5
RECEIPT=examples/mcp-transport-diagnostics/proof/receipts/search.receipt.json
node packages/cli/bin/knolo.mjs receipt verify "$RECEIPT" --pack "$IMAGE"
node packages/cli/bin/knolo.mjs receipt cite "$RECEIPT" --pack "$IMAGE"
```

A receipt verifies integrity and retrieval provenance. It does not establish that a claim is true.
