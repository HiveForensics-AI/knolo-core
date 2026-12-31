# Fictional Android support windows

Refs #294 · Lane 3 · Apache-2.0

For Fable-8 select exactly one region and carrier policy. OS and security terms are in years from the specified event. Include the anniversary, clamping leap day to February 28 in a non-leap year.

On 2027-02-28 the North/Cloud three-year OS term from 2024-02-29 is on its last inclusive day. Compare the Wave variant and the South purchase-based policy. Unknown carriers or absent required dates return hold. This checks a fictional eligibility window only, never actual update availability.

### Reproduce from the repository root

```sh
npm ci
npm run build -w @knolo/core
npm run build -w @knolo/box
npm run build -w @knolo/mcp
python3 examples/android-support-window-pack/test_decisions.py
node examples/android-support-window-pack/smoke.mjs
```

Passed on Linux with Node 24 and Python 3.12. The independent Python test checks 9 fixed outcomes. The separate stdio smoke uses workspace Box, then Knolo MCP 0.2.7 and CLI 6.2.14 (workspace and npm). It retrieves each complete record and compares it with the fixture, exports a real query for the first rejection case, verifies and cites it in a fresh directory and rejects a one-byte image change. The image, receipt and output are included.

Synthetic examples only. A receipt checks query integrity. It cannot establish the correctness of a decision, actual device safety or standards compliance. No model calls or hardware tests.

### Inspect the evidence

The [fixture](cases.json) keeps the expected outcomes separate from the searchable records. Match means the stated condition holds under the exercise rules, reject means it fails, and hold means evidence is insufficient. The exported query identifies case 1. See the [actual output](verification/output.txt), [mount guide](../../docs/guides/pack-share-mount.md) and [receipt guide](../../docs/guides/receipt-bundle.md).

- sha256 `84495b6df0b17286634ccf5e158534dc82f1562592d118cdc9825029755e4808`
- stateRoot `sha256-59ebf4d2b250edff6722920ce468cc04eed32798fc7e67d6bd90375fa4309dd2`

```sh
cd examples/android-support-window-pack/verification
node ../../../packages/cli/bin/knolo.mjs receipt verify proof.json --pack skills.v5
node ../../../packages/cli/bin/knolo.mjs receipt cite proof.json --pack skills.v5
```

Pass a new directory as the optional argument to smoke.mjs to retain a new pair. Paths, timing and receipt IDs can vary.
