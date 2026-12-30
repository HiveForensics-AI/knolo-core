# GrowthBook Warehouse-Native Feature Flags, CUPED Experimentation & Edge SDK Caching Knowledge Pack

Original Apache-2.0 engineering runbook covering GrowthBook SDK payload encryption/CDN caching, warehouse-native SQL metric governance, SRM alerts, and guardrails.

## Included Skills
- `sdk-payload-caching-and-streaming` - Zero-Downtime SDK Payload Caching & Encrypted Features
- `warehouse-native-metrics-and-srm-checks` - Warehouse-Native Metric Hygiene & Sample-Ratio-Mismatch Guards
- `cuped-variance-reduction-and-flag-hygiene` - CUPED Variance Reduction & Clean Sticky Bucketing

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 0ce55815559e3b25867b55a5aef0540de6e410d73e0e8f54e151eac0141edc8a`)
- Verified `stateRoot`: `sha256-2ce6dc439f9ac4d7efd5dd376507ffc7719a6dffab87eae1777d532a247a78a1`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/growthbook-warehouse-native-experiments-pack/build.mjs
node examples/growthbook-warehouse-native-experiments-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
