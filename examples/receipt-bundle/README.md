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

## Reproduce a Markdown report

Two detectors count synthetic meteors. Detector A catches a higher fraction
of both bright and faint signals. Detector B catches a higher fraction
overall. Grouping the observations explains the reversal.

From the repository root after `npm ci`, choose a new output directory and run
these commands.

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
node examples/receipt-bundle/meteor-report.mjs create meteor-run
node examples/receipt-bundle/meteor-report.mjs check meteor-run
```

The [example](meteor-report.mjs) builds a V5 image and searches it through
`@knolo/tools`. It writes `report.md` with a table and a Markdown citation.
Each run generates its own receipt, so compare the report with files from the
same run. To repeat the check elsewhere, copy just `report.md`, `query.json`
and `meteors.v5` to a directory and pass it to `check`.

To see the difference between a verified source and a correct calculation,
change the pooled rate for A in `report.md` from 27% to 72%. Try both checks.

```bash
node packages/cli/bin/knolo.mjs receipt cite meteor-run/query.json --pack meteor-run/meteors.v5 --format markdown
node examples/receipt-bundle/meteor-report.mjs check meteor-run
```

The first command still prints the same citation. The second fails because
it recalculates the table from the exact byte ranges the search returned
and compares the full report. Restore 27% for a passing check. Neither
command uses a model or a registry.
