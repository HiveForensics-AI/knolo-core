# Fictional Windows Update dependency review

Refs #294 · Lane 3 · Apache-2.0

Only Oak7 is in scope. End date inclusive. Validate the catalog for cycles. Each prerequisite must already be present or have an explicit one-hop replacement. The target must be covered at the end. Paper exercise only.

The invented KB-FIC-D can satisfy the dependency on KB-FIC-B only after KB-FIC-A is present. A cycle rejects the catalog and a missing catalog node or inventory yields hold. This does not read or modify an operating system. No privileged steps or repair commands are involved.

### Reproduce from the repository root

```sh
npm ci
npm run build -w @knolo/core
npm run build -w @knolo/box
npm run build -w @knolo/mcp
python3 examples/windows-update-graph-pack/test_decisions.py
node examples/windows-update-graph-pack/smoke.mjs
```

Passed on Linux with Node 24 and Python 3.12. The independent Python test checks 11 fixed outcomes. The separate stdio smoke uses workspace Box, then Knolo MCP 0.2.7 and CLI 6.2.14 (workspace and npm). It retrieves each complete record and compares it with the fixture, exports a real query for the first rejection case, verifies and cites it in a fresh directory and rejects a one-byte image change. The image, receipt and output are included.

Synthetic examples only. A receipt checks query integrity. It cannot establish the correctness of a decision, actual device safety or standards compliance. No model calls or hardware tests.

### Inspect the evidence

The [fixture](cases.json) keeps the expected outcomes separate from the searchable records. Match means the stated condition holds under the exercise rules, reject means it fails, and hold means evidence is insufficient. The exported query identifies case 1. See the [actual output](verification/output.txt), [mount guide](../../docs/guides/pack-share-mount.md) and [receipt guide](../../docs/guides/receipt-bundle.md).

- sha256 `f88b105d3cbf1d893c0aaf8e2fca34a907a3413ffeb862fd5e74d18a89aac302`
- stateRoot `sha256-3269cdcc14f961f336e3e6ec1997a687257e32e7a8b400a4461bbacf33ca8c63`

```sh
cd examples/windows-update-graph-pack/verification
node ../../../packages/cli/bin/knolo.mjs receipt verify proof.json --pack skills.v5
node ../../../packages/cli/bin/knolo.mjs receipt cite proof.json --pack skills.v5
```

Pass a new directory as the optional argument to smoke.mjs to retain a new pair. Paths, timing and receipt IDs can vary.
