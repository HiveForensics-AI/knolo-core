# Knolo Open-Source Challenge submission

**Lane 3 — open-license Knowledge Pack with local receipt verify/cite evidence.**

This pack adds four original engineering checklists for choosing and implementing NIST SP 800-63-4 identity (IAL), authenticator (AAL), and federation (FAL) assurance levels, and for migrating off restricted authenticators. It includes an Apache-2.0 license and notices, a clean V5 image pin, reproducible local build and receipt evidence, and a tampered-receipt rejection check.

## Reproduce from the repository root

```bash
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/nist-sp-800-63-4-identity-pack/build.mjs
node examples/nist-sp-800-63-4-identity-pack/verify.mjs
```

Expected verification result: `ok: true`, `verifyOk: true`, and `tamperedRejected: true` with a digest-mismatch failure for the altered pack hash. The script prints the image SHA-256 and stateRoot and checks the live receipt against the pin, README, and `verification/pins.json`. It writes per-run receipts/reports only to an OS temporary directory, leaving the checkout clean.

## Scope and limitations

This pack is an engineering orientation aid, not compliance advice, an audit, or a certification. The guideline and its interpretations can change; users must check the current text on pages.nist.gov. A receipt proves local integrity/replay against the pin, not the correctness of guideline statements. Source and license details are in `README.md` and `NOTICE.md`.
