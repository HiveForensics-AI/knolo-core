# pack-woocommerce-import

An original, redistributable Knolo V5 Knowledge Image for running
WooCommerce product imports safely, built from four short operations
notes written for this pack. It shows the full pack workflow: build
the image, mount it with the read-only MCP server, run one query,
export the portable receipt, and verify and cite it.

The pack ships with the checker its notes describe. `check-import.mjs`
implements the preflight rules (required columns, unique SKUs, price
and stock sanity) and the three GTIN buckets (ok / missing / bad)
against a synthetic CSV fixture, so an agent that mounts the pack can
also run the exact code the notes talk about.

The image is local-first and deterministic. It does not call a model,
and it does not download anything. All product data in the fixture is
synthetic; the pack contains no client data, no credentials, and no
private transcripts.

## What it contains

- `sources/import-preflight.md` — file-shape and row-level checks to
  run before an import touches a store, and the counts to record.
- `sources/barcode-gtin-checks.md` — the GTIN check-digit rule, the
  ok / missing / bad buckets, and spreadsheet traps.
- `sources/resumable-import-runs.md` — idempotent upserts by SKU, a
  persisted done-list, batching, and backoff.
- `sources/post-import-acceptance.md` — count reconciliation,
  spot-checks, and rollback readiness.
- `check-import.mjs` — the preflight and GTIN checker the notes
  describe, with `check-import.test.mjs` unit tests.
- `fixtures/products.csv` — eight synthetic rows covering every
  bucket: valid GTINs, blank GTINs, a bad check digit, a duplicate
  SKU, a zero price, and invalid stock values.

## Pin

Built from the sources in this directory, the image is deterministic:

- SHA-256: `00556ec08e0988e5a96480659115fd35e119a1867b7cf01bbcc020157d6831b0`
- stateRoot: `sha256-6d68d97a1e048ec8535005ea33de6a543f4328113476655c4b7e6c19d6dfb483`

## Run it

From the repository root, with `@knolo/core` and `@knolo/mcp` already
built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/pack-woocommerce-import/run.mjs
node --test examples/pack-woocommerce-import/check-import.test.mjs
node examples/pack-woocommerce-import/check-import.mjs examples/pack-woocommerce-import/fixtures/products.csv
```

`run.mjs` builds the image into a temporary directory, starts
`packages/mcp/bin/knolo-mcp.mjs` over stdio, runs one `knolo_search`
for the GTIN note, then runs `knolo receipt export`,
`knolo receipt verify`, and `knolo receipt cite`. It fails if the
receipt does not verify with `decision: allow`, if the cite state
root does not match the pin, if a one-byte change to the image still
verifies, or if the checker summary drifts from the hand-counted
fixture buckets. It writes nothing outside its temporary directory.

A run prints one line, for example:

```json
{"sha256":"00556ec08e0988e5a96480659115fd35e119a1867b7cf01bbcc020157d6831b0","stateRoot":"sha256-6d68d97a1e048ec8535005ea33de6a543f4328113476655c4b7e6c19d6dfb483","receiptId":"qr_31af6a908c4c43788b295026","integrity":"record-and-replay","decision":"allow","checker":{"rows":8,"gtinOk":4,"gtinMissing":2,"gtinBad":2,"duplicateSkus":["SKU-002"],"duplicateRows":1,"invalidPrice":2,"invalidStock":2,"missingSku":0}}
```

The `receiptId` changes per run. The `sha256` and `stateRoot` are
stable for these sources; re-run to reproduce them from your own
checkout.

## What a receipt means

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it
returns hits. `knolo receipt verify` checks the bundle against the
image bytes, the state root, and the policy root, and replays the
query plan. `decision: allow` means the policy allowed the query; it
does not mean the note is correct. A receipt is an integrity check.
It does not mean a claim is proven.

`knolo receipt cite` prints a `knolo-verified-answer-v1` object that
names the bundle hash and the pack pin. It does not cover an answer
sentence.

## License

The source notes, the checker, and the fixture are Apache-2.0, the
license of this repository.
