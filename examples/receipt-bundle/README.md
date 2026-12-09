# Receipt bundle check

This page checks a portable receipt bundle in the browser. It loads
`verifyKnoloReceiptBundleV1` from the workspace build of `@knolo/core`. It
does not contact a registry and it does not upload the receipt.

Build `@knolo/core` first. From the repository root:

```bash
npm run build --workspace @knolo/core
python3 -m http.server 8754
```

Open `http://127.0.0.1:8754/examples/receipt-bundle/verify.html`, then choose
a bundle JSON file and the pinned image.

The same function runs from Node:

```bash
node examples/receipt-bundle/verify.mjs bundle.json image.v5
```

A receipt is an integrity check. It does not mean a claim is proven. An
evidence bundle checks the record digest and the image pins. It does not
replay the tool.

## CI fixture

[`receipt-bundle.yml`](../../.github/workflows/receipt-bundle.yml) runs on
pushes and pull requests. It uses the local `knolo-verify` Action with
`cli-version: 6.2.11` to check [`sample.v5`](sample.v5), then runs
`knolo receipt verify` against [`sample.receipt.json`](sample.receipt.json).
Both files are committed, so CI checks their existing pins instead of
regenerating a matching pair before verification. Either failed check fails
the job.

The sample is a synthetic, unredacted query receipt for
`FROM chunk SEARCH "refund" LIMIT 5`, with principal `mcp:reader`. Its image
contains one short refund-policy chunk. Verification checks the image byte
digest, state root, policy, record digest, query replay, and authorization.
It does not prove that a refund policy is true.

Run the same receipt check from the repository root without a workspace
build:

```bash
npm exec --yes --package=@knolo/cli@6.2.11 -- knolo receipt verify \
  examples/receipt-bundle/sample.receipt.json \
  --pack examples/receipt-bundle/sample.v5
```

Installing the CLI requires npm access; receipt verification uses only the
local bundle and image. A modified receipt or a different image must return
a nonzero exit code. The CLI receipt tests cover both failures.

The Action does not yet accept receipt bundles. Once that input lands,
switch the direct CLI step to the Action's receipt-bundle input; keep the
exact CLI version pin and the committed fixture pair.
