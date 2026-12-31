# Machined assembly clearance

Refs #294 · Lane 3 · Apache-2.0

Subtract the sum of maximum insert dimensions from the minimum slot dimension. Signed deviations are relative to nominal. Use whole micrometres and accept equality at the required gap.

A minimum slot of 10000 µm and two in-spec inserts at 4030 and 6010 µm give a worst-case gap of −40 µm. This fails a zero-clearance threshold even though each part may be within tolerance. The evaluator uses decimal conversion followed by integer arithmetic and checks the hand-calculated gaps separately. Submicron inputs stay unresolved.

The searchable image contains neutral drawing labels and input dimensions. Hand-calculated gaps stay in cases.json outside the image. The smoke sends only retrieved rows to Python and compares the returned gaps against those answers.

### Reproduce from the repository root

```sh
npm ci
npm run build -w @knolo/core
npm run build -w @knolo/box
npm run build -w @knolo/mcp
python3 examples/machined-stack-pack/test_decisions.py
node examples/machined-stack-pack/smoke.mjs
```

Passed on Linux with Node 24 and Python 3.12. The independent Python test checks 7 fixed outcomes. The separate stdio smoke uses workspace Box, then Knolo MCP 0.2.7 and CLI 6.2.14 (workspace and npm). It retrieves each complete record and compares it with the fixture, exports a real query for the first rejection case, verifies and cites it in a fresh directory and rejects a one-byte image change. The image, receipt and output are included.

Synthetic examples only. A receipt checks query integrity. It cannot establish the correctness of a decision, actual device safety or standards compliance. No model calls or hardware tests.

### Inspect the evidence

The [fixture](cases.json) keeps the expected outcomes separate from the searchable records. Match means the stated condition holds under the exercise rules, reject means it fails, and hold means evidence is insufficient. The exported query identifies case 1. See the [actual output](verification/output.txt), [mount guide](../../docs/guides/pack-share-mount.md) and [receipt guide](../../docs/guides/receipt-bundle.md).

- sha256 `76c6afd75adb4ed6caa61280c5b7770c9743ad6f0fdf5d329ea9ee399df34735`
- stateRoot `sha256-8274919415cc84132feffd36062563d154e024dca1d26f54fdb7ae42a75843f3`

```sh
cd examples/machined-stack-pack/verification
node ../../../packages/cli/bin/knolo.mjs receipt verify proof.json --pack skills.v5
node ../../../packages/cli/bin/knolo.mjs receipt cite proof.json --pack skills.v5
```

Pass a new directory as the optional argument to smoke.mjs to retain a new pair. Paths, timing and receipt IDs can vary.
