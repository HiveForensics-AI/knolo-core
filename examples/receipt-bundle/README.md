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
