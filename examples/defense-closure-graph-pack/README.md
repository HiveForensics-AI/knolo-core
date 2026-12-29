# Offense→Defense→Control Closure Graph Pack

A receipt-verifiable Knowledge Pack that closes the loop for an agent:
known-exploited CVE → MITRE ATT&CK exploitation technique → MITRE D3FEND
countermeasures → NIST SP 800-53 Rev.5 controls, with computed defense/
control gaps and a MITRE ATLAS AI-threat module. Snapshot 2026-12-29;
every source version and SHA-256 is pinned in `data/manifest.json`.

Corpus: 1,183 official CTID mappings from 419 known-exploited CVEs
(CISA KEV) to ATT&CK techniques; 5,410 CTID mappings from 109 NIST
SP 800-53 Rev.5 controls to ATT&CK; 5,042 D3FEND countermeasure links
(151 countermeasures) inferred through shared digital artifacts over
608 techniques; ATLAS 2026.12 (17 tactics, 240 techniques/sub-techniques,
44 mitigations, 85 case studies); 166 techniques marked as candidates
from the sibling CISA ICS pack. Computed gaps: 22 KEV-mapped techniques
with no countermeasure inferred, 27 with no NIST control mapped, 96
techniques CTID records as non-mappable.

Reading rules: CVE→technique is CTID's asserted exploitation mapping;
technique→countermeasure is D3FEND inference via shared artifacts
(candidate defense, not a guarantee); technique→control is CTID's
official mapping (coverage is not proof of effectiveness as
implemented); ICS candidate techniques are labeled candidate, never
observed behavior. CIS Controls are deliberately excluded
(CC BY-NC-ND 4.0 is incompatible with a redistributable pack).

Pins (filled from the lab build):

- `verification/skills.v5` SHA-256: `5e43a6ee98d2f85add192a6e0e13d8ed85336d521a8ee8286c207acf1e574688`
- `stateRoot`: `sha256-7a710113c176af71d77498023f6d74fabb70a7210fefaf9a676b706b2ba41930`
- Snapshot JSON SHA-256:
  `010b5115c7e8caec2e490cd41cac4dd93b1d5ef638ce2de04c788473b1a4c0b7`
  (build refuses hash/count drift, fail-closed)
- Export: `663 chunks, 1,120,059 bytes`, `skipped: []`, Apache-2.0, no
  `--allow-private`.

## Rebuild and verify

From the repository root, with Node.js 20+ and workspace dependencies
installed (`npm ci`):

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/defense-closure-graph-pack/build.mjs
node examples/defense-closure-graph-pack/verify.mjs
```

`verify.mjs` starts the real local `@knolo/mcp` stdio server against the
pinned image, runs a live `knolo_search`, exports the audit receipt with
`knolo receipt export --redact`, verifies and cites it, and confirms
fail-closed behavior: tampered bundle digest rejected, one-byte flip
rejected, field whitelist and closure-edge integrity enforced on every
run.

## Vendor registry (GPU entity resolution)

Build-time embeddings (sentence-transformers/all-MiniLM-L6-v2, RTX 5090
lab, 2026-12-29) over the sibling ICS pack's vendor names: 863 distinct
normalized entities, 371,953 exhaustive candidate pairs scored, 21
auto-links (cosine >= 0.85, manually audited — all same vendor family)
and a 23-pair review band (0.80-0.85, candidates only, known false
pairs exist). The pack ships the linkage table as text
(`data/entity-linkage.json`, SHA-256 pinned in the manifest); no vector
store, runtime search stays lexical. Product-string identity linkage
was audited on GPU (9,558 strings, 1,482,001 pairs) and rejected:
high-similarity product pairs are neighbouring versions/models, not
the same entity.

## Refresh

```bash
python3 examples/defense-closure-graph-pack/tools/build_snapshot.py \
  --ics-snapshot <path-to-ics-graph-snapshot.json> --workers 8
# optional, GPU lab: canonical vendor/product registry
python3 examples/defense-closure-graph-pack/tools/entity_resolution.py \
  --ics-snapshot <path-to-ics-graph-snapshot.json>
```

This is a dated snapshot. Mappings and catalogs change; check source
versions in the manifest before treating it as current. Receipts prove
integrity/replay against the pin, not that a defense works.

Sources and licenses: see `NOTICE.md`.
