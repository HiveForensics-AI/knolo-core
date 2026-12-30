# EU NIS2 Engineering Readiness Pack

An original Apache-2.0 Knowledge Pack for engineering, security, GRC, and digital-infrastructure teams preparing controls, evidence, and incident-reporting workflows for **Directive (EU) 2022/2555 (NIS2)** and **Commission Implementing Regulation (EU) 2024/2690**. It complements `examples/eu-ai-act-engineering-readiness-pack/` and `examples/eu-cra-engineering-readiness-pack/` (PR #5024).

Five focused skills cover:

1. `scoping-and-classification` — Annex I (high criticality) vs. Annex II (other critical sectors), SME size-cap thresholds (Recommendation 2003/361/EC), size-independent entities (DNS, TLD, QTSP), Essential vs. Important entity tiers, and Member State transposition deadline (`2024-10-17`).
2. `risk-management-art21` — all ten mandatory Article 21(2)(a)–(j) cybersecurity risk-management measures mapped to concrete engineering evidence, plus Implementing Regulation (EU) 2024/2690 applicability for cloud, data centre, CDN, DNS, TLD, MSP, MSSP, online platforms, and trust service providers.
3. `incident-reporting-art23` — operational runbook for significant incident reporting to CSIRTs/national competent authorities (`<= 24h` early warning, `<= 72h` incident notification + IoCs, intermediate report on request, `<= 1 month` final/progress report), plus Article 23(2) affected-recipient duties.
4. `governance-and-enforcement` — Article 20 management-body approval, accountability, and training obligations; ex-ante vs. ex-post supervision; Article 32–33 remedial powers; Article 34 minimum maximum administrative fine ceilings (`EUR 10M / 2%` Essential; `EUR 7M / 1.4%` Important).
5. `nis2-vs-cra-interplay` — side-by-side engineering crosswalk comparing **NIS2** (*entity security & incident reporting*) vs. **EU CRA** (*product-with-digital-elements security & vulnerability/incident reporting*) so dual-scope teams track clocks, channels, and shared evidence cleanly.

This pack is an engineering orientation checklist, not a legal classification, conformity certificate, or legal advice. It uses original paraphrase and links to public EUR-Lex sources checked `2026-12-30`. Always verify national transposition statutes, Implementing Regulation (EU) 2024/2690 applicability, and sector-specific rules with qualified counsel.

**Receipt note:** A Knolo receipt proves pack-byte and replay integrity (`sha256` + `stateRoot`). It does **not** prove legal compliance or certify regulatory claims.

No secrets, private data, hosted vector database, model calls, or remote query service are used. Build and receipt verification run entirely locally.

## Verified image pin

- `skills.v5` SHA-256: `ab3a8523b6a53ff2aaee5cb588fc8fa78bd8c4d1d5c5fec8ca917a50c4ff197a`
- `stateRoot`: `sha256-e5ccc21e54dbe01247a6f6a28c4e4325bd58bf81782d9e4a881c6ddb21e371d4`
- Size / chunks: `45247` bytes, `33` chunks

The same pin is recorded in `verification/pins.json`; the packed bytes are `verification/skills.v5`. After editing any skill, rebuild the image and update these values from `pins.json`; `verify.mjs` asserts that `README.md` and `skills.v5` agree.

## Rebuild and verify

From repository root, with Node.js 20+ and npm workspace dependencies installed (`npm ci --ignore-scripts`):

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/exchange
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
npm run build --workspace @knolo/box
node examples/eu-nis2-engineering-readiness-pack/build.mjs
node examples/eu-nis2-engineering-readiness-pack/verify.mjs
```

`build.mjs` rebuilds `verification/skills.v5`, `pins.json`, `policy.json`, and `export-report.json` in an isolated temporary publisher home. `verify.mjs` mounts the committed image through the real local `@knolo/mcp` server over stdio, runs two distinct `knolo_search` queries (Article 23 reporting and the NIS2-vs-CRA crosswalk), exports a redacted receipt bundle via `knolo receipt export --redact`, runs `knolo receipt verify` and `knolo receipt cite`, and runs two negative controls confirming both tampered `byteSha256` and tampered `stateRoot` bundles are rejected. Pass `--save-receipts` to refresh the committed receipt artifacts under `verification/`.

## Verified query receipt snapshot

See `verification/`:

- `search.receipt.json` — redacted portable receipt bundle (`knolo receipt export --redact`)
- `search.verify.json` — `knolo receipt verify` output (`ok: true`, `integrity: "record-and-replay"`, `redactedCaller: true`)
- `search.cite.json` — `knolo receipt cite` output (`knolo-verified-answer-v1`)
- `search.verify-tampered.json` — negative controls confirming modified `byteSha256` and modified `stateRoot` both fail verification

## License, attribution, and disclosure

Pack content and arrangement are licensed under **Apache-2.0** (`LICENSE`). See `NOTICE.md` for regulatory attribution boundaries.

**Disclosure:** This pack's original paraphrase checklists, scripts, and verification outputs were drafted and tested with AI coding assistant support under the direction and review of the human entrant (`MXer120`), who authorizes this contribution under Apache-2.0.
