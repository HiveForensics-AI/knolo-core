# GLEIF LEI ownership pack

A reusable, redistributable Knowledge Pack over the complete GLEIF Level 2
ownership graph: **361,831 legal entities** and **495,913 relationship
records** (857,744 records total) from the GLEIF Golden Copy published
2026-12-29 16:00:00 UTC, enriched with whitelisted Level 1 entity
reference data. Mount it locally over MCP, search by LEI, legal name,
jurisdiction, or parent LEI, and prove what was used with a portable
receipt — no network and no GLEIF API call at query time.

## Why this pack

Before building, we audited what already exists (2026-12-29): `examples/`
in this repository has no entity-registry or ownership pack, and a GitHub
search of open pull requests found zero covering GLEIF, LEI, company
registry, beneficial ownership, USAspending, ClinicalTrials, USPTO, or
CourtListener, while CVE packs already had ten open pull requests and the
SEC space was covered by a Form D pack. Entity identity and ownership are
the first question in investigations, fraud and chargeback review, and
regulated or air-gapped deployments cannot call an external registry API.
The LEI system is the global, CC0-licensed answer to "who is who and who
owns whom", so this pack makes that graph local, pinned, and
receipt-verifiable offline.

## What is inside

- Entity skills grouped by legal jurisdiction (278 jurisdictions),
  sorted by legal name. Each line carries LEI (ISO 17442), legal name,
  jurisdiction, entity category, entity and registration status,
  headquarters city and country, validation level when not fully
  corroborated, parent LEIs by relationship code, and successor LEI when
  reported. Legal form, registration authority, and creation year are in
  the pinned snapshot. Child counts are not stored in the snapshot: the
  top-parents index lists counts for the 500 parents with the most
  reported children, and any other child count is derivable by counting
  relationship records for that parent LEI in `data/edges.jsonl.gz`.
- Relationships embedded in each entity line as parent LEIs by code
  (DP direct, UP ultimate, FM fund manager, SF sub-fund, FT feeder, BR
  branch): 128,073 direct-consolidation, 134,264 ultimate-consolidation,
  154,290 fund-manager, 75,832 sub-fund, 1,426 feeder, and 2,028
  international-branch records. Searching a parent LEI finds its
  children; the full edge list is pinned in `data/edges.jsonl.gz`.
- Forensic triage indexes: the 500 parents with the most reported
  children, and a legal-name collision index from an entity-resolution
  audit (see below). Stale registration (77,023 entities LAPSED, RETIRED,
  ANNULLED, or DUPLICATE) and entity-supplied-only validation (30,978
  entities) are searchable directly in the entity lines via the status
  and `val:SUPPLIED-ONLY` tokens.
- `data/entities.jsonl.gz` (22,400,085 bytes) and `data/edges.jsonl.gz`
  (9,584,312 bytes): the pinned snapshot, with the extra whitelisted
  fields documented in `data/manifest.json`.

Categories: GENERAL 189,985; FUND 169,515; BRANCH 1,854;
RESIDENT_GOVERNMENT_ENTITY 475; INTERNATIONAL_ORGANIZATION 2. Largest
jurisdictions: LU 28,484; US-DE 27,943; FR 26,421; DE 18,120; US 18,088;
GB 17,714; IN 16,060; ES 15,156; KY 14,718; IE 13,329.

## Data boundary and cleaning

Source files are the official GLEIF Golden Copy CSVs
`20261229-1600-gleif-goldencopy-lei2-golden-copy.csv.zip` (LEI-CDF 3.1,
3,543,007 records, SHA-256
`f34ce633c743dc95d09126648c2bc48ebf21b4f464daeec07379a7aad9540d43`) and
`20261229-1600-gleif-goldencopy-rr-golden-copy.csv.zip` (RR-CDF 2.1,
496,075 records, SHA-256
`fe690c2e84ba552ff60e2fa1d9dc1faca10641fc826924672a430dea67999586`),
published under CC0 1.0. Extraction is whitelist-only: the exact source
columns kept are mapped in `data/manifest.json`; address lines, postal
codes, other entity names, and associated or successor names were never
copied. Sole proprietors (natural persons) were excluded: 26 graph nodes
removed, 162 relationships touching an excluded or missing endpoint
dropped, and 4 relationship endpoints had no Level 1 record. That
cleaning left 77 entities with no remaining relationship in the
snapshot; they are kept and declared as `isolatedEntities` in
`data/manifest.json` (the build refuses drift from that count) rather
than silently dropped. Duplicate
LEIs in the source: 0. Duplicate relationship keys: 0. One annulled
entity (`4469000001BG7ASKSB18`) fails the ISO 17442 mod-97 checksum in
the source data; it is kept and flagged in the manifest rather than
silently dropped.

Snapshot pins: entities SHA-256
`f328231a5b69909a42fd61edee1404a44f47a158320a6d52319f93ba31e71068`,
edges SHA-256
`8d048c659b866f36f35befc73e5cc08d88d838c4d91e4e68f506094541121d80`.
The build refuses hash, count, whitelist, or sole-proprietor drift
(fail-closed, offline).

## Entity-resolution audit

Legal-name collisions were audited over all 361,831 entities with
character 3-gram TF-IDF cosine similarity, jurisdiction blocking, and a
0.90 threshold (`tools/name_collision_audit.py`, method and full summary
in `data/collisions.json`). Exact normalized-name collisions: 5,384
groups covering 14,173 entities, 3,063 of them spanning more than one
jurisdiction. Near-duplicate pairs at cosine 0.90 or higher within the
same jurisdiction, excluding exact duplicates: 35,516 pairs, dominated
by numbered fund series that must not be merged. A collision is a triage signal for impersonation or
duplicate-registration checks; it never asserts two LEIs are the same
entity, and no records were merged. A GPU run was attempted in the
collection environment (RTX 5090, torch cu128); the instance GPU pool
queued the process without starting it, so the published numbers are the
identical-method CPU sparse computation, declared as such in
`data/collisions.json`.

## Reading the data honestly

- A parent link is as reported to the LEI system, validated to the level
  shown. Level 2 covers accounting consolidation and fund relationships,
  not every shareholder; it is evidence to check, not proof of
  beneficial ownership.
- Absence from this pack means only that the entity reported no Level 2
  relationship in this Golden Copy. Most of the 3,543,007 LEI holders are
  not in the graph.
- LAPSED registration (75,875 entities) means the record was not renewed
  on schedule; the entity may still exist.
- The Golden Copy is republished three times a day. Check the publish
  date above before treating this snapshot as current; refresh with
  `tools/build_snapshot.py`.

## Pins

- `verification/skills.v5` SHA-256: `35af3564fe3078b5a8de9dc55b67f17076709540146e10b783b3d444c17de6d8`
- `stateRoot`: `sha256-90722bef2476897d427bcf1f8fc7cc613fbf57a9f57ec76ab6773b52e952e0ce`
- Export: `4,837 chunks, 51,778,066 bytes, `skipped: []``, Apache-2.0, no `--allow-private`.

## Build and verify

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
npm run build --workspace @knolo/cli
node examples/gleif-lei-ownership-pack/build.mjs
node examples/gleif-lei-ownership-pack/verify.mjs
```

`verify.mjs` checks the snapshot pins, counts, field whitelist, and
absence of sole proprietors, then starts the real local `@knolo/mcp`
stdio server against the pinned image, runs a live `knolo_search`
and asserts a returned hit actually carries the queried LEI or entity
name (relevance, not just hit count), exports the audit receipt with `knolo receipt export --redact`, verifies
it (`ok: true`, `integrity: record-and-replay`), cites it
(`knolo-verified-answer-v1`), and confirms fail-closed behavior: a
tampered bundle digest is rejected and flipping one byte of a copy of
the image fails both `knolo verify` and receipt verification. Receipts
prove integrity and replay against the pin, not that a reported
relationship is true.

Size and latency, measured: the image is 51,778,066 bytes and the
pinned snapshot adds 31,984,397 bytes of gzip data (about 84 MB of
committed binary data in total), so this is a bulk reference pack, not
a lightweight example. This repository does not use Git LFS (no LFS
rules in `.gitattributes`, no LFS step in CI), so the snapshot and
image are committed as plain binaries like every other pack artifact;
that is a declared limit of this pack, and a maintainer who prefers
LFS or a release-asset layout can move them without changing the pins.
Because verification at this size is minutes-scale, CI runs it in its
own `gleif-pack-verify` job instead of the main test job. A full `verify.mjs` run
(snapshot gates, MCP search, receipt export/verify/cite, tamper checks)
took about 3 minutes on a 16-core clean-room instance; search over an
image of this size is minutes-scale in the current runtime. An earlier
fuller text layout (136 MB of skills) exceeded the box build's CBOR
segment array ceiling (`Invalid array length` in canonical CBOR
encoding) and a 91 MB image exceeded practical search latency, which is
why entity lines are compact and defaults are omitted as documented
above.

Prepared with AI assistance; the human contributor reviewed the data
boundary, license, and verification output before submission.
