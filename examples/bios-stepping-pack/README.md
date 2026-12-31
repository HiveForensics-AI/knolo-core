# Synthetic BIOS and CPU stepping matrix

Refs #294 · Lane 3 · Apache-2.0

For Birch and Otter, support tuples are board revision, CPU stepping and minimum version. Use the explicit oldest-first order. Reject withdrawn builds. Hold if the tuple or installed version is unlisted.

For revision B and S2, release 1.9 precedes 1.10 despite lexical ordering. Version 1.11 is withdrawn. Revision A needs 1.12 and an unknown stepping stays unresolved. These are invented identifiers. No firmware is supplied or installed.

### Reproduce from the repository root

```sh
npm ci
npm run build -w @knolo/core
npm run build -w @knolo/box
npm run build -w @knolo/mcp
python3 examples/bios-stepping-pack/test_decisions.py
node examples/bios-stepping-pack/smoke.mjs
```

Passed on Linux with Node 24 and Python 3.12. The independent Python test checks 9 fixed outcomes. The separate stdio smoke uses workspace Box, then Knolo MCP 0.2.7 and CLI 6.2.14 (workspace and npm). It retrieves each complete record and compares it with the fixture, exports a real query for the first rejection case, verifies and cites it in a fresh directory and rejects a one-byte image change. The image, receipt and output are included.

Synthetic examples only. A receipt checks query integrity. It cannot establish the correctness of a decision, actual device safety or standards compliance. No model calls or hardware tests.

### Inspect the evidence

The [fixture](cases.json) keeps the expected outcomes separate from the searchable records. Match means the stated condition holds under the exercise rules, reject means it fails, and hold means evidence is insufficient. The exported query identifies case 1. See the [actual output](verification/output.txt), [mount guide](../../docs/guides/pack-share-mount.md) and [receipt guide](../../docs/guides/receipt-bundle.md).

- sha256 `04f318d0a7104474fbca709696a0bcd49e9fddc91661fc24c6c6f30e95bd1e9a`
- stateRoot `sha256-b6809d7f4326e67a63434ba48ea8bd40da6d4898db820c94e15f760cb3184a25`

```sh
cd examples/bios-stepping-pack/verification
node ../../../packages/cli/bin/knolo.mjs receipt verify proof.json --pack skills.v5
node ../../../packages/cli/bin/knolo.mjs receipt cite proof.json --pack skills.v5
```

Pass a new directory as the optional argument to smoke.mjs to retain a new pair. Paths, timing and receipt IDs can vary.
