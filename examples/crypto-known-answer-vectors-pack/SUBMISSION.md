# Knolo Open-Source Challenge submission

**Lane 3 — open-license Knowledge Pack with local receipt verify/cite evidence.**

This pack adds 38 published cryptographic known-answer vectors across six skills (AES single-block, HKDF, HMAC, PBKDF2, digest examples, and ChaCha20-Poly1305 AEAD) with a local offline oracle that recomputes every vector from the packed image bytes. It includes an Apache-2.0 license and notices, a clean V5 image pin, reproducible local build and receipt evidence, and a tampered-receipt rejection check.

## Reproduce from the repository root

```bash
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/crypto-known-answer-vectors-pack/build.mjs
node examples/crypto-known-answer-vectors-pack/oracle.mjs
node examples/crypto-known-answer-vectors-pack/verify.mjs
```

Expected verification result: the oracle reports `ok: true` with 38 recomputed vectors across six families; `verify.mjs` reports `ok: true`, `verifyOk: true`, and `tamperedRejected: true` with a digest-mismatch failure for the altered pack hash. The verifier checks the live receipt against the pin, README, and `verification/pins.json`. It writes per-run receipts/reports only to an OS temporary directory, leaving the checkout clean.

## Scope and limitations

A receipt proves local integrity/replay against the pin, not the correctness of any algorithm implementation. The oracle checks Node's OpenSSL bindings against the published values; other implementations must be checked in their own test suites. Source and license details are in `README.md` and `NOTICE.md`.
