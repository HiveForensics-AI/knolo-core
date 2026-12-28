# Knolo Open-Source Challenge submission

**Lane 3 — open-license Knowledge Pack with local receipt verify/cite evidence.**

This pack adds four original engineering checklists for applying the NIST Secure Software Development Framework (SSDF v1.1, NIST SP 800-218, February 2022): the PO, PS, PW, and RV practice groups covering all 20 practices, from defining security requirements to root-cause analysis of shipped vulnerabilities. It includes an Apache-2.0 license and notices, a clean V5 image pin, reproducible local build and receipt evidence, and a tampered-receipt rejection check.

## Reproduce from the repository root

```bash
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/nist-sp-800-218-ssdf-pack/build.mjs
node examples/nist-sp-800-218-ssdf-pack/verify.mjs
```

Expected verification result: `ok: true`, `verifyOk: true`, and `tamperedRejected: true` with a digest-mismatch failure for the altered pack hash. The script prints the image SHA-256 and stateRoot and checks the live receipt against the pin, README, and `verification/pins.json`. It writes per-run receipts/reports only to an OS temporary directory, leaving the checkout clean.

## Scope and limitations

This pack is an engineering orientation aid, not compliance advice, an audit, or a certification. The framework and its interpretations can change; users must check the current text on csrc.nist.gov. A receipt proves local integrity/replay against the pin, not the correctness of framework statements. Source and license details are in `README.md` and `NOTICE.md`.
