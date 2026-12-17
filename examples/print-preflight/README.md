# Print preflight / 印刷用の画像サイズ早見表

How many pixels cover a 91 × 55 mm business card with 3 mm of bleed on each
edge at 300 PPI? The canvas is 97 × 61 mm. Round up once on each axis to get
**1146 × 721 px**. Rounding the trim and the two margins separately can
overshoot the minimum.

名刺の仕上がりが 91 × 55 mm、塗り足しが各辺 3 mm なら、原稿は 97 × 61 mm。
300 PPI では幅と高さをそれぞれ切り上げて **1146 × 721 px** です。

The six charts cover a business card, sticker, bookmark, postcard, photo strip
and unfolded invitation. Each has three bleed options and three resolutions.
These are example jobs. Confirm the dimensions and rounding rule with your
printer. The original charts, code and sample receipt are under Apache-2.0.

## Build and query

Use Node 24.16 or later. Run at the repo root with a new output directory.

```sh
npm ci
npm run build --workspace @knolo/core --workspace @knolo/box --workspace @knolo/mcp
node --test examples/print-preflight/charts.test.mjs
node examples/print-preflight/demo.mjs print-output
```

After setup the demo runs offline. It builds only generated Markdown with
`@knolo/box`, exports the files scope, then mounts the pin with `@knolo/mcp`
over stdio. Each English and Japanese lookup must reach the same object.
Use `"名刺"` with the quotes. Knolo drops the unquoted two-character term.
The math test checks both axes of all 54 sizes independently of retrieval.

The demo exports the Japanese query receipt with caller redaction, verifies
and cites it, and replays the committed sample against the new image.
Changing only the bookmark dimensions creates another valid image that must
reject the business card receipt. The receipt binds the query to the whole
pack. It cannot establish that the chart or the job ticket is correct.

## Check the pin on a second machine

Only `files.v5` and `card.receipt.json` go into the new directory. Omit the
directory argument to discard the outputs. To reproduce the fixed results
below, use the committed sample. Substitute `print-output/card.receipt.json`
for a fresh receipt with its own ID and bundle digest.

```sh
node packages/cli/bin/knolo.mjs receipt verify examples/print-preflight/sample.receipt.json --pack print-output/files.v5
node packages/cli/bin/knolo.mjs receipt cite examples/print-preflight/sample.receipt.json --pack print-output/files.v5
```

Selected fields from `receipt verify`

```json
{
  "ok": true,
  "receiptId": "qr_4fc38e25cc4c494eb53d9492",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

The `receipt cite` output includes the image SHA-256 and state root.

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-edab02f1b2ac276a9ab1ce082ad4b4d3252cfad0900036c1623b866277b10a79",
  "pack": {
    "byteSha256": "b7a9c1b448a7998c24167e22ceb858f3b0489228aa1c961fad640d293e8f1bc3",
    "stateRoot": "sha256-78ea6b63f54271908d24fa852f46e396f8efe497499c3e7be815208e996b5825"
  }
}
```

See [pack sharing](../../docs/guides/pack-share-mount.md) and
[portable receipts](../../docs/guides/receipt-bundle.md) for the workflows.
