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

Changing either file clears the previous report. If you click Check again
while a read is pending, only the latest request can display its result.

Run the UI state tests from the repository root with
`node --test examples/receipt-bundle/check.test.mjs`. These tests use a
stand-in for the verifier and do not require a workspace build. For a
browser check, verify a pair, replace either file and confirm the report
clears immediately. Click Check to evaluate the new pair.
