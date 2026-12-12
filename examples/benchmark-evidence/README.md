# Benchmark Evidence Pack

This Knolo pack gives a reviewer a repeatable way to challenge a reported benchmark gain. In the included synthetic example, the baseline scores 3/4 and an incomplete candidate scores 3/3. One held-out example is missing, so the tool withholds the comparison. Re-evaluating the candidate on the same four examples yields one candidate-only correct prediction and three agreements. Neither outcome estimates performance on future data.

The demo builds a skills-only Knowledge Image, exports it, mounts a copy with the digest pinned, and queries the comparison procedure through the Knolo MCP server. It then exports a redacted receipt, verifies it on the copied image and prints a portable citation. A one-byte change to the image must fail verification. The synthetic outcome is checked separately from the receipt.

## Reproduce

From the repository root, with Node.js 24.16 or later and npm:

```sh
npm install
npm run build --workspaces --if-present
node examples/benchmark-evidence/run.mjs
```

Pass a new output directory as the only argument to keep the exact image, portable receipt and verification JSON. Omit it to run in a temporary directory that is removed on exit. After dependency installation, the demo runs locally with no model or hosted service.

Verify the included copy independently:

```sh
node packages/cli/bin/knolo.mjs receipt verify examples/benchmark-evidence/evidence/benchmark.receipt.json --pack examples/benchmark-evidence/evidence/skills.v5
node packages/cli/bin/knolo.mjs receipt cite examples/benchmark-evidence/evidence/benchmark.receipt.json --pack examples/benchmark-evidence/evidence/skills.v5
```

The procedure and synthetic data are original and licensed under Apache-2.0. AI assistance was used to write and test the example. See the existing [pack sharing guide](../../docs/guides/pack-share-mount.md) for platform details and [receipt guide](../../docs/guides/receipt-bundle.md) for replay semantics.
