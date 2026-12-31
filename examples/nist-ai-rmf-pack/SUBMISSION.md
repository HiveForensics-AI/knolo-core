# Knolo Open-Source Challenge submission

**Lane 3 — open-license Knowledge Pack with local receipt verify/cite evidence.**

This pack adds four original engineering checklists for adopting the NIST AI Risk Management Framework (AI RMF 1.0, NIST AI 100-1, January 2023): the GOVERN, MAP, MEASURE, and MANAGE core functions with their nineteen categories and the seven trustworthiness characteristics. It includes an Apache-2.0 license and notices, a clean V5 image pin, reproducible local build and receipt evidence, and a tampered-receipt rejection check.

## Reproduce from the repository root

```bash
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/nist-ai-rmf-pack/build.mjs
node examples/nist-ai-rmf-pack/verify.mjs
```

Expected verification result: `ok: true`, `verifyOk: true`, and `tamperedRejected: true` with a digest-mismatch failure for the altered pack hash. The script prints the image SHA-256 and stateRoot and checks the live receipt against the pin, README, and `verification/pins.json`. It writes per-run receipts/reports only to an OS temporary directory, leaving the checkout clean.

## Scope and limitations

This pack is an engineering orientation aid, not compliance advice, an audit, or a certification. The framework and its interpretations can change; users must check the current text on airc.nist.gov. A receipt proves local integrity/replay against the pin, not the correctness of framework statements. Source and license details are in `README.md` and `NOTICE.md`.
