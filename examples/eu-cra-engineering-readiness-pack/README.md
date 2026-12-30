# EU Cyber Resilience Act (CRA) Engineering Readiness Pack

An original Apache-2.0 Knowledge Pack for software engineering, security, and open-source teams preparing controls and evidence for **Regulation (EU) 2024/2847 (Cyber Resilience Act)**. Five focused skills cover:

1. `delivery-readiness` — product-with-digital-elements inventory, phased timeline (`2026-09-11` Art. 14 reporting for commercial manufacturers; `2027-12-11` full application & Art. 24(3) steward reporting), and release-gate matrix.
2. `role-and-classification` — manufacturer, open-source software steward (Art. 24), substantial modifier, importer/distributor, and Annex III (Class I / II) / Annex IV risk-tier screening.
3. `vulnerability-reporting-art14` — Article 14 operational runbook for 24-hour early warning, 72-hour notification, and 14-day / 1-month final reports via the ENISA Single Reporting Platform.
4. `sbom-and-annex-i-controls` — Article 13 + Annex I essential cybersecurity properties, machine-readable SBOM (CycloneDX/SPDX), vulnerability monitoring, and Annex VII technical documentation file checklist.
5. `open-source-stewards-and-sanctions` — Article 24 light-touch playbook for open-source software stewards, commercial FOSS due diligence, and Article 64 administrative penalty tier orientation.

This pack is an engineering orientation checklist, not a legal classification, conformity certificate, or legal advice. It uses original paraphrase and links to public Official Journal and European Commission sources checked `2026-12-30`. Always verify consolidated law, delegated/implementing acts, harmonised standards, and product facts with qualified counsel.

**Receipt note:** A Knolo receipt proves pack-byte and replay integrity (`sha256` + `stateRoot`). It does **not** prove legal compliance or certify regulatory claims.

No secrets, private data, hosted vector database, model calls, or remote query service are used. Build and receipt verification run entirely locally.

## Verified image pin

- `skills.v5` SHA-256: `9c9e498cafeaa5ac720be6f4f0d8fbc24a0b6fdc1b7473bb6e3020448c66394d`
- `stateRoot`: `sha256-80ffa701a26b4189130c508feaf436f87bea049a0051e7c8cd08e612defa62a4`
- Size / chunks: `42867` bytes, `26` chunks

The same pin is recorded in `verification/pins.json`; the packed bytes are `verification/skills.v5`. After editing any skill, rebuild the image and update these values from `pins.json`; `verify.mjs` asserts that `README.md` and `skills.v5` agree.

## Rebuild and verify

From repository root, with Node.js 20+ and npm workspace dependencies installed (`npm ci --ignore-scripts`):

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/exchange
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
npm run build --workspace @knolo/box
node examples/eu-cra-engineering-readiness-pack/build.mjs
node examples/eu-cra-engineering-readiness-pack/verify.mjs
```

`build.mjs` rebuilds `verification/skills.v5`, `pins.json`, `policy.json`, and `export-report.json`. `verify.mjs` mounts the committed image through the real local `@knolo/mcp` server over stdio, runs `knolo_search`, exports a redacted receipt bundle via `knolo receipt export --redact`, runs `knolo receipt verify`, runs `knolo receipt cite`, and confirms a tampered `byteSha256` bundle is rejected. Pass `--save-receipts` to refresh the committed receipt artifacts under `verification/`.

## Verified query receipt snapshot

See `verification/`:

- `search.receipt.json` — redacted portable receipt bundle (`knolo receipt export --redact`)
- `search.verify.json` — `knolo receipt verify` output (`ok: true`, `integrity: "record-and-replay"`, `redactedCaller: true`)
- `search.cite.json` — `knolo receipt cite` output (`knolo-verified-answer-v1`)
- `search.verify-tampered.json` — negative control confirming a modified `byteSha256` fails verification

## License and attribution

Pack content and arrangement are licensed under **Apache-2.0** (`LICENSE`). See `NOTICE.md` for regulatory attribution boundaries.
