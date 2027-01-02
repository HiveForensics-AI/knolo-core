# Stripe Webhooks, Double-Entry Ledger & Payment Idempotency Knowledge Pack

Original Apache-2.0 engineering runbook covering Stripe webhook signature verification, idempotency key lifecycle, and double-entry ledger reconciliation.

## Included Skills
- `webhook-signature-and-replay-defense` - Stripe Webhook Raw-Body HMAC Verification & Replay Protection
- `payment-idempotency-key-lifecycle` - Payment Mutation Idempotency Keys & Recovery States
- `double-entry-ledger-reconciliation` - Double-Entry Financial Ledger & Payout Reconciliation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: ea2a97f5efe4920c52c53071d888be486fce1fd43d34850c0c489ac336c4015e`)
- Verified `stateRoot`: `sha256-1218ed9e81b2e1b5be9c4908dbdb2af339cb8cf042f0795cc2dbe9d7e2dd7db7`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/stripe-webhooks-ledger-idempotency-pack/build.mjs
node examples/stripe-webhooks-ledger-idempotency-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
