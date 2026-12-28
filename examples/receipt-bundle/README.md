# Receipt bundle check

This page checks a portable receipt bundle in the browser. It loads
`verifyKnoloReceiptBundleV1` from the workspace build of `@knolo/core`. It
does not contact a registry and it does not upload the receipt.

## Run the browser and Node examples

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

## Check a selection without a server

A reviewer can build one self-contained page from a trusted checkout.
The recipient needs only a browser. From the repository root, with
workspace dependencies installed and Node 20 or later, run

```sh
npm run build --workspace @knolo/core
cd examples/receipt-bundle/offline
npm ci --ignore-scripts
npm test
```

Copy just `dist/check.html` to an empty folder. Open the copy, even offline.
The command prints its SHA-256. Authenticate the checker separately from
the files under review. The build includes Core and licence notices. Its
only development dependency is a pinned copy of esbuild-wasm. The page
contains no sample image, policy or receipt.

To try a mixed selection, use `skills.v5` in the
[Windows CI verification folder](../windows-node-ci-pack/verification/).
Choose both `search.receipt.json` and `search.cite.json`. Only the receipt
verifies. The citation is a pointer. Select **Show only unverified files**
to locate it. Change any input to clear the old results. Cancel stops
the worker.

For a keyboard check, press Space on **Check files**. If you stay on
that button, focus moves to the summary, which should read **1 of 2
verified**. Tab to the filter and press Space to leave only the citation
in the list. Try again with a different pin to get **0 of 2 verified**.

For a particular edition, paste its 64 lowercase `byteSha256` digits
from an independent trusted source. A different pin rejects even a
matching pair of files. Leaving it blank checks internal consistency
only. A replay can confirm a denial. Read the policy decision shown
for each query. Evidence records do not replay tools.

Choose one image up to 32 MiB and up to 32 receipt bundles totalling
16 MiB. Use the CLI for larger files. This checks each selected bundle
independently. It does not reconcile an export manifest or establish
that a particular receipt was expected.
