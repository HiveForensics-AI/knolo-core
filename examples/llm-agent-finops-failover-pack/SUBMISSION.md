# Knolo Open-Source Challenge submission

**Lane 3 — Reusable two-pack Apache-2.0 Knowledge Pack with composition/attestation, redacted receipt verify/cite, and dual tamper proofs (#294).**

This submission contributes two original composable engineering Knowledge Packs
(`upstream` LLM token-economics & rate-limit invariants + `derived` spend
circuit-breaker & provider failover runbooks) built with `@knolo/box`, composed
and attested with `@knolo/cli`, and queried through `@knolo/mcp` over stdio.

## Reproduce from the repository root

```bash
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/llm-agent-finops-failover-pack/verify.mjs
```

Expected output reports `ok: true`, `composeVerified: true`,
`attestVerified: true`, `compositionTamperRejected: true`,
`liveReceiptVerified: true`, `committedReceiptVerified: true`,
`receiptTamperRejected: true`, and `redactedCaller: true`. All runtime
artifacts are written to `os.tmpdir()`, leaving the checkout spotless.

## Scope

A receipt is an integrity check against pinned bytes and policy roots; it does
not prove external provider pricing or operational compliance. See `LICENSE`
and `NOTICE.md`.
