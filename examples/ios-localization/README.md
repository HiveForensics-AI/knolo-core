# iOS localization review pack

Use this local pack to triage three different reports from the same localized build. A wrong conversion type needs a format review. An unexpected count needs a branch test. A misplaced order number needs a comparison of display order with logical text. Each drill supplies a synthetic input and a next step a reviewer can check without a production record.

From the repository root after installing workspace dependencies, run

```sh
npm run build -w @knolo/box
npm run build -w @knolo/exchange
npm run build -w @knolo/mcp
node examples/ios-localization/test.mjs
```

The script builds with knolo-box in an isolated home, exports the public skills, pins the image, and connects a client to @knolo/mcp in memory. It checks three top results against distinct fixture markers and requires an unrelated query to return no hits. Each positive result goes through receipt export, verify and cite, checking the cited image against the build pin. Temporary files are removed on exit.

See [a captured run](./output.txt) for all three pins and verification results. Receipt identifiers and bundle hashes may change between runs. A receipt checks retrieval integrity. It cannot tell whether an app actually renders a translation correctly.

Original fixture content and code licensed under [Apache-2.0](../../LICENSE).
