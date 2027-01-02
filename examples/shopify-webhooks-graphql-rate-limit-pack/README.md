# Shopify GraphQL Cost-Based Throttling, HMAC Webhooks & Bulk Operations Knowledge Pack

E-commerce integration standards for Shopify Admin GraphQL calculated query cost throttling, X-Shopify-Hmac-Sha256 webhooks, and asynchronous Bulk Operations.

## Included Skills
- `shopify-graphql-cost-throttle-and-bulk` - GraphQL Calculated Cost Leaky Bucket, Pinned API Versions & Bulk Operations
- `shopify-hmac-webhooks-and-eventbridge` - Raw-Body X-Shopify-Hmac-Sha256 Verification, 5-Second Ack & Mandatory GDPR Webhooks
- `shopify-token-scopes-and-reconciliation` - Minimal OAuth Scopes, Offline vs Online Tokens & Periodic Order Reconciliation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 1eb27e69cd3bb1c1f4791cb631fe7456b22899b6ba9b956b2437afcaec9f7108`)
- Verified `stateRoot`: `sha256-fb3e848b84cffa8166db9273e912e53d5362df5ec41c2c795aa321fc15d138e8`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/shopify-webhooks-graphql-rate-limit-pack/build.mjs
node examples/shopify-webhooks-graphql-rate-limit-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
