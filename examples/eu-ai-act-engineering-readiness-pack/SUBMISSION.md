# Knolo Open-Source Challenge submission

**Lane 3 — open-license Knowledge Pack with local receipt verify/cite evidence.**

This pack adds four original engineering checklists for EU AI Act delivery readiness, role mapping, high-risk-system control evidence, and transparency/human-oversight engineering. It includes an Apache-2.0 license and notices, a clean V5 image pin, reproducible local build and receipt evidence, and a tampered-receipt rejection check.

## Reproduce from the repository root

```bash
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
node examples/eu-ai-act-engineering-readiness-pack/build.mjs
node examples/eu-ai-act-engineering-readiness-pack/verify.mjs
```

Expected verification result: `ok: true`, `verifyOk: true`, and `tamperedRejected: true` with a digest-mismatch failure for the altered pack hash. The script prints the image SHA-256 and stateRoot and checks the live receipt against the pin, README, and `verification/pins.json`. It writes per-run receipts/reports only to an OS temporary directory, leaving the checkout clean. CI runs this verifier in a separate step after `npm run release:check`.

## Scope and limitations

This pack is an engineering orientation aid, not legal advice, a classification, or compliance certification. Legal deadlines and interpretations can change; users must check the current Official Journal and consult qualified counsel. A receipt proves local integrity/replay against the pin, not the correctness of legal or operational claims. Source and license details are in `README.md` and `NOTICE.md`.
