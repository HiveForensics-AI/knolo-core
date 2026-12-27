# Adyen & Braintree HMAC Webhooks, 3DS2 SCA Flows & Settlement Reconciliation Knowledge Pack

Enterprise payment processing standards for Adyen/Braintree async webhook authorization, 3DS2 SCA challenges, idempotency keys, and settlement-report reconciliation.

## Included Skills
- `adyen-braintree-hmac-webhooks-and-async` - HMAC Signature Verification, Fast [accepted] Ack & Async Capture State Machines
- `adyen-braintree-idempotency-and-3ds2` - Idempotency-Key Retries, Minor-Unit Integer Amounts & 3DS2 SCA Frictionless Flows
- `adyen-braintree-settlement-reconciliation` - Automated Settlement Detail Reconciliation, Chargeback Evidence & PCI Scope Minimization

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 4ed0d0c06cb51f6c242cfddaa671ff73362a6cb844a428c1f7723b943d204fc4`)
- Verified `stateRoot`: `sha256-039e146472c52affa14ebe677d10085fee0ca49cddafd66d2fa00f949e6ce63b`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/adyen-braintree-3ds-webhook-reconcile-pack/build.mjs
node examples/adyen-braintree-3ds-webhook-reconcile-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
