# EU Digital Operational Resilience Act (DORA) Engineering Readiness Pack

An original Apache-2.0 Knowledge Pack for financial engineering, security, GRC, and ICT third-party risk teams implementing **Regulation (EU) 2022/2554 (DORA)** — in full force since **17 January 2025**. Together with `eu-cra-engineering-readiness-pack` (CRA) and `eu-nis2-engineering-readiness-pack` (NIS2), it completes an EU digital compliance readiness trilogy. Five focused skills cover:

1. `ict-risk-management-ch2` — Chapter II (Articles 5–16) governance, full vs simplified Article 16 eligibility, and core engineering control-to-evidence mappings.
2. `incident-classification-reporting-ch3` — Chapter III (Articles 17–23) major ICT-related incident classification and **RTS (EU) 2025/301** timelines (`4 h` initial from major classification / max `24 h` from awareness, `72 h` intermediate, `1 month` final), compared side-by-side with NIS2 and CRA.
3. `resilience-testing-tlpt-ch4` — Chapter IV (Articles 24–27) risk-based annual testing and **3-year Threat-Led Penetration Testing (TLPT)** live-production safeguards.
4. `third-party-ict-risk-ch5` — Chapter V (Articles 28–44) concentration risk, **Register of Information (RoI)** templates under **ITS (EU) 2024/2956**, mandatory **Article 30** contractual clauses (all ICT vs CIF-supporting), and Critical ICT Third-Party Provider (CTPP) oversight.
5. `eu-trilogy-crosswalk-dora-nis2-cra` — *Lex specialis* precedence (**DORA Art. 1(2)** & **NIS2 Art. 4(1)–(2)**), product-vs-organization boundaries with **CRA (Reg. 2024/2847)**, and shared evidence architecture guidance.

This pack is an engineering orientation checklist, not a legal classification, conformity certificate, or legal advice. It uses original paraphrase and links to public Official Journal / EUR-Lex sources checked `2026-12-30`. Always verify consolidated law, delegated/implementing acts, national transpositions, and entity facts with qualified counsel.

**Receipt note:** A Knolo receipt proves pack-byte and replay integrity (`sha256` + `stateRoot`). It does **not** prove legal compliance or certify regulatory claims.

No secrets, private data, hosted vector database, model calls, or remote query service are used. Build and receipt verification run entirely locally.

## Verified image pin

- `skills.v5` SHA-256: `1c1354ed56ccb72a1e8d21653cb73e9e7612a80766387abe8ba384998fa35623`
- `stateRoot`: `sha256-751f54eb0bc799ef9640b24aa2e18920e79b7d2d269738d02d2fe0559d121784`
- Size / chunks: `50658` bytes, `30` chunks

The same pin is recorded in `verification/pins.json`; the packed bytes are `verification/skills.v5`. After editing any skill, rebuild the image and update these values from `pins.json`; `verify.mjs` asserts that `README.md` and `skills.v5` agree.

## Rebuild and verify

From repository root, with Node.js 20+ and npm workspace dependencies installed (`npm ci --ignore-scripts`):

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/exchange
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
npm run build --workspace @knolo/box
node examples/eu-dora-engineering-readiness-pack/build.mjs
node examples/eu-dora-engineering-readiness-pack/verify.mjs
```

`build.mjs` rebuilds `verification/skills.v5`, `pins.json`, `policy.json`, and `export-report.json`. `verify.mjs` mounts the committed image through the real local `@knolo/mcp` server over stdio, runs two distinct `knolo_search` queries, exports a redacted receipt bundle via `knolo receipt export --redact`, runs `knolo receipt verify`, runs `knolo receipt cite`, and confirms **both** a tampered `byteSha256` and a tampered `stateRoot` bundle are rejected. Pass `--save-receipts` to refresh the committed receipt artifacts under `verification/`.

## Verified query receipt snapshot

See `verification/`:

- `search.receipt.json` — redacted portable receipt bundle (`knolo receipt export --redact`)
- `search.verify.json` — `knolo receipt verify` output (`ok: true`, `integrity: "record-and-replay"`, `redactedCaller: true`)
- `search.cite.json` — `knolo receipt cite` output (`knolo-verified-answer-v1`)
- `search.verify-tampered.json` — negative controls confirming modified `byteSha256` and `stateRoot` both fail verification

## License and attribution

Pack content and arrangement are licensed under **Apache-2.0** (`LICENSE`). See `NOTICE.md` for regulatory attribution boundaries.
