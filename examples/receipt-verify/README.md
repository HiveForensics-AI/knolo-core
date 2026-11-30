# Browser receipt verification example

This static page verifies a portable V5 query receipt bundle in the browser using the browser-safe root entry of `@knolo/core`.

From the repository root:

```sh
npm run build --workspace @knolo/core
python3 -m http.server 8000
```

Open:

`http://localhost:8000/examples/receipt-verify/`

Select the exported bundle JSON and the exact pinned V5 Knowledge Image bytes. The page performs verification locally; it does not upload either file or contact a registry.

A redacted bundle reports `recordDigestVerified: false`. Query-result roots, policy authorization, image byte digest, and state root are still checked. See [receipt format and stability rules](../../docs/RECEIPTS.md).
