# CISA Known Exploited Vulnerabilities (KEV) Pack

A real-data Knowledge Pack for agents answering "what do we patch first,
and by when" — 1,870 entries from the CISA Known Exploited Vulnerabilities
catalog, version 2026.12.28 released 2026-12-28, snapshot taken
2026-12-29, mounted locally over MCP with verifiable receipts. Every entry
is a CVE with reliable evidence of exploitation in the wild, carrying
CISA's required remediation action, federal due date, known ransomware
campaign use, and forensic triage flag, so an agent can cite the catalog
entry instead of paraphrasing a scanner report.

## Verified image pin

- `skills.v5` SHA-256: `7823c2ee0e81ec6ea6cd5534e5a8ba354531fc0749e4434d1d8934a68752fa60`
- `stateRoot`: `sha256-f2166bc45507579d247a780fa1af3cefbb4878bfe53a3a4079bcb9f1149d7d2a`
- Snapshot JSON SHA-256: `ed83f649dd2df117fa1f7cbc22690ee541fc50145d8c1c7b569ff9951517b261` (also in `data/manifest.json`)

The packed bytes are `verification/skills.v5`; the same pin is recorded in
`verification/pins.json`. After refreshing the snapshot, rebuild and update
these values; `verify.mjs` checks that README, manifest, and image agree.

## Rebuild and verify

From the repository root, with Node.js 20+ and workspace dependencies
installed (`npm ci`):

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/cisa-kev-pack/build.mjs
node examples/cisa-kev-pack/verify.mjs
```

`build.mjs` is offline and deterministic in input: it refuses to build if
the snapshot hash, row count, or catalog version differs from
`data/manifest.json`, generates one skill per vendor with at least five
catalog entries (newest first, at most 150 entries per file), grouped
skills for the long tail, an overview skill with aggregates, and compact
triage indexes for known-ransomware and forensic-triage entries, then
exports the pinned V5 image with `knolo-box export` (Apache-2.0, no
`--allow-private`). Rebuilding from the same snapshot reproduces the image
byte-for-byte (same SHA-256 and `stateRoot`); only `builtAt` in
`pins.json` moves.

`verify.mjs` starts the real local `@knolo/mcp` stdio server against the
pinned image, runs a live `knolo_search`, exports the server-written audit
receipt with `knolo receipt export --redact`, verifies it with
`knolo receipt verify`, cites it with `knolo receipt cite`, and confirms
fail-closed behavior: a tampered bundle digest is rejected and flipping
one byte of a copy of the image fails both `knolo verify` and receipt
verification. It also enforces the snapshot field whitelist on every run.
Fresh receipts are written only under an OS temporary directory; the
committed `verification/search.*` files are a sample from one successful
run (regenerate them with `KNOLO_KEV_WRITE_SAMPLES=1`).

Direct verify/cite against the committed sample:

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/cisa-kev-pack/verification/search.receipt.json \
  --pack examples/cisa-kev-pack/verification/skills.v5
node packages/cli/bin/knolo.mjs receipt cite \
  examples/cisa-kev-pack/verification/search.receipt.json \
  --pack examples/cisa-kev-pack/verification/skills.v5
```

## Example questions for a mounted agent

- "Which Microsoft vulnerabilities in the KEV catalog have known
  ransomware campaign use? Cite CVE IDs and due dates."
- "What does CISA require for CVE-2026-152654, and by when?"
- "Which entries added this month are flagged for forensic triage?"

## Data notes and limits

- Inclusion means CISA has reliable evidence of active exploitation; it
  is a prioritization signal, not a severity score. Absence from the
  catalog does not mean a vulnerability is safe or unexploited.
- Due dates are remediation deadlines for U.S. federal civilian agencies
  under CISA Binding Operational Directive guidance; other organizations
  can treat them as a risk-based target, not a legal deadline.
- Known ransomware campaign use "Unknown" means CISA lacks confirmation
  of ransomware use, not that it is ruled out. CWE codes are present only
  where CISA assigned them.
- The catalog changes several times a week. This is a pinned snapshot of
  catalog 2026.12.28; check the catalog version before treating it as
  current, and refresh with `tools/build_snapshot.py` when needed.
- A receipt proves integrity/replay against the pin, not that a catalog
  entry is complete or that remediation succeeded.

## Sources and license

Source: the official CISA KEV JSON feed
(`https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json`),
a U.S. government work released under CC0 1.0, validated against the
official schema from the `cisagov/kev-data` mirror at collection time
(`tools/build_snapshot.py` reproduces the snapshot; it is optional — the
committed JSON is canonical and the build is offline). This pack is
Apache-2.0. See `NOTICE.md`.

Prepared with AI assistance; the human contributor reviewed the data
boundary, license, and verification output before submission.
