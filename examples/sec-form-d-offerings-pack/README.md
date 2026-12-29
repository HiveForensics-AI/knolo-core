# SEC Form D Private Offerings Pack

A real-data Knowledge Pack for agents answering "who is raising private
capital, where, and how much" — 8,151 SEC Form D / Form D/A filings
(private securities offerings) filed 2026-11-05 to 2026-12-18, snapshot
2026-12-20, mounted locally over MCP with verifiable receipts. Every filing
line carries its accession number and EDGAR link, so an agent can cite the
primary source instead of paraphrasing a database.

## Corporate fields only (privacy boundary)

Form D filings contain related-person names, addresses, and phone numbers.
This pack excludes all of it. The pinned snapshot
(`data/form-d-snapshot.csv`) carries issuer-level fields only: accession,
CIK, issuer name, form, filed date, business state, incorporation state,
SIC code, industry group, total offering amount, total amount sold, and
the EDGAR link. `verify.mjs` enforces the column whitelist and scans for
personal-data patterns on every run.

## Verified image pin

- `skills.v5` SHA-256: `94613da6d951e72b5dce548be51a36815383dd5d29618bcb36e6414c8c0d0c70`
- `stateRoot`: `sha256-38df6073c8f37c3ed6a86531fbd663e93d923025a011e29bc6f2dbd005b8b609`
- Snapshot CSV SHA-256: `a2e670b0da9bd0b71f20d63c5611e272734bb6168d7404c5abb8e8f70ce0b783` (also in `data/manifest.json`)

The packed bytes are `verification/skills.v5`; the same pin is recorded in
`verification/pins.json`. After changing the snapshot, rebuild and update
these values; `verify.mjs` checks that README, manifest, and image agree.

## Rebuild and verify

From the repository root, with Node.js 20+ and workspace dependencies
installed (`npm ci`):

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/sec-form-d-offerings-pack/build.mjs
node examples/sec-form-d-offerings-pack/verify.mjs
```

`build.mjs` is offline and deterministic in input: it refuses to build if
the snapshot hash differs from `data/manifest.json`, generates one skill
per issuer business state (newest first) plus an overview skill with
aggregates, then exports the pinned V5 image with `knolo-box export`
(Apache-2.0, no `--allow-private`). Rebuilding from the same snapshot
reproduces the image byte-for-byte (same SHA-256 and `stateRoot`); only
`builtAt` in `pins.json` moves.

`verify.mjs` starts the real local `@knolo/mcp` stdio server against the
pinned image, runs a live `knolo_search`, exports the server-written audit
receipt with `knolo receipt export --redact`, verifies it with
`knolo receipt verify`, cites it with `knolo receipt cite`, and confirms
fail-closed behavior: a tampered bundle digest is rejected and flipping
one byte of a copy of the image fails both `knolo verify` and receipt
verification. Fresh receipts are written only under an OS temporary
directory; the committed `verification/search.*` files are a sample from
one successful run.

Direct verify/cite against the committed sample:

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/sec-form-d-offerings-pack/verification/search.receipt.json \
  --pack examples/sec-form-d-offerings-pack/verification/skills.v5
node packages/cli/bin/knolo.mjs receipt cite \
  examples/sec-form-d-offerings-pack/verification/search.receipt.json \
  --pack examples/sec-form-d-offerings-pack/verification/skills.v5
```

## Example questions for a mounted agent

- "Which California issuers filed Form D for pooled investment funds this
  month? Cite accession numbers."
- "What did accession 0002171245-26-000001 report as total offering amount
  and amount sold?"
- "Which states had the most private-offering filings in this snapshot?"

## Data notes and limits

- Form D/A amends an earlier filing; the same offering can appear twice.
- Total offering amount is the reported offering size, not money raised;
  total amount sold is as reported at filing time. Many funds report
  `Indefinite`. Amounts are unaudited and may be amended later.
- SIC code is present only where the base compilation reported it;
  industry group (from the filing itself) is the reliable sector field.
- A receipt proves integrity/replay against the pin, not that a filing's
  contents are true or that an offering is legitimate. Not investment
  advice.

## Sources and license

Base compilation: `wjewell3/recent-sec-form-d-offerings` (CC0 1.0),
derived from SEC EDGAR public-domain data, pinned at the revision recorded
in `data/manifest.json`. Offering amounts and industry group were
extracted from each filing's EDGAR primary document with a corporate-field
whitelist (`tools/build_snapshot.py` reproduces the snapshot; it is
optional — the committed CSV is canonical and the build is offline).
This pack is Apache-2.0. See `NOTICE.md`.

Prepared with AI assistance; the human contributor reviewed the data
boundary, license, and verification output before submission.
