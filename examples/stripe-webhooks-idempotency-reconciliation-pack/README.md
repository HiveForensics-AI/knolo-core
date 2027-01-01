# Payment Webhooks Idempotency Keys, Signature Verification & Ledger Reconciliation Pack

Original Apache-2.0 engineering runbook covering Stripe/payment webhook HMAC verification, raw-body parsing, database-backed idempotency keys, and async event queues.

## Included Skills
- `hmac-raw-body-and-idempotent-inbox` - Raw-Body HMAC Signature Verification & Transactional Inbox
- `outbound-idempotency-and-nightly-reconciliation` - Deterministic Outbound Idempotency Keys & Ledger Reconciliation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: a3f730814b930e5c95a0fa32305686fc80f722572fa06ce3c3f88e5119975517`)
- Verified `stateRoot`: `sha256-fac921cbb855195237a3e200bb9371635d1b2d924a6bf72515d5cfa47721a834`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/stripe-webhooks-idempotency-reconciliation-pack/build.mjs
node examples/stripe-webhooks-idempotency-reconciliation-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
