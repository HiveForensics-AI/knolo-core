# Benchmark Evidence Pack

This Knolo pack gives a reviewer a repeatable way to challenge a reported benchmark gain. In the included synthetic example, the baseline scores 3/4 and an incomplete candidate scores 3/3. One held-out example is missing, so the tool withholds the comparison. Re-evaluating the candidate on the same four examples yields one candidate-only correct prediction and three agreements. Neither outcome estimates performance on future data.

The demo builds a skills-only Knowledge Image, exports it, mounts a copy with the digest pinned, and queries the comparison procedure through the Knolo MCP server. It retrieves three notes: freezing the evaluation contract, checking paired comparisons and reporting the limits. It exports and verifies a redacted receipt and portable citation for each note. A one-byte change to the image must fail verification. The synthetic outcome is checked separately from the receipt.

## Reproduce

From the repository root, with Node.js 24.16 or later and npm:

```sh
npm install
npm run build --workspaces --if-present
node --test examples/benchmark-evidence/compare.test.mjs
node examples/benchmark-evidence/run.mjs
```

Pass a new output directory as the only argument to keep the exact image, portable receipts and verification JSON. Omit it to run in a temporary directory that is removed on exit. After dependency installation, the demo runs locally with no model or hosted service.

The included image is pinned to SHA-256
`67b4c45c12594b4babd4daa31dd0843d5fa15a342e9b70147e449176d84e02bc`
and state root
`sha256-b57a097c91c24d744731f60439287c0ad0f1448a96ab5a93d3fca3235f05c709`.
All three receipts return `ok: true`, `integrity: record-and-replay`
and `decision: allow`. The full verify and cite output is in
[verification.json](evidence/verification.json).

Verify the included copy independently. Use `compare`, `contract` or `report` as the receipt name:

```sh
node packages/cli/bin/knolo.mjs receipt verify examples/benchmark-evidence/evidence/compare.receipt.json --pack examples/benchmark-evidence/evidence/skills.v5
node packages/cli/bin/knolo.mjs receipt cite examples/benchmark-evidence/evidence/compare.receipt.json --pack examples/benchmark-evidence/evidence/skills.v5
```

The procedure and synthetic data are original and licensed under Apache-2.0. An AI agent produced and tested this example for entrant Andrew Winton. See the existing [pack sharing guide](../../docs/guides/pack-share-mount.md) for platform details and [receipt guide](../../docs/guides/receipt-bundle.md) for replay semantics.
