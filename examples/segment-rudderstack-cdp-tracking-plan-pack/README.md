# RudderStack & Segment CDP Event Transformations, Warehouse Sync & Consent Routing Knowledge Pack

Customer Data Platform engineering for RudderStack/Segment Tracking Plan enforcement, consent-aware destination routing, warehouse sync cadence, and retry replays.

## Included Skills
- `cdp-tracking-plans-and-violation-routing` - Enforced Tracking Plans, Blocking/Quarantining Schema Violations & Versioned Specs
- `cdp-consent-management-and-pii-filtering` - Consent-Category Destination Filtering, Edge PII Stripping & GDPR Deletion APIs
- `cdp-warehouse-sync-and-device-vs-cloud-mode` - Preferring Cloud Mode Over Device Mode, Warehouse Sync Cadence & Dead-Letter Replays

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 8b8096b1aa29ad4066da7457e841c36a5255875317c5f33147389bf242df3de8`)
- Verified `stateRoot`: `sha256-2d533ea73baa4940561a8f35d80ea92cf0e70f64cfc625e79c5f1242e29c560c`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/segment-rudderstack-cdp-tracking-plan-pack/build.mjs
node examples/segment-rudderstack-cdp-tracking-plan-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
