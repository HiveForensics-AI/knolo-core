# CNCF Crossplane Composition Functions, Claim Isolation & Provider Scaling Pack

Original Apache-2.0 engineering runbook covering Crossplane XRDs/Compositions, Observe-Only adoption, ProviderConfig IAM isolation, and API-rate-limit tuning.

## Included Skills
- `observe-only-adoption-and-deletion-guards` - Observe-Only Resource Adoption & DeletionPolicy Orphan Safety
- `provider-memory-and-cloud-rate-limits` - Crossplane Provider Polling Intervals & Rate-Limit Control

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: e17ff9c4dcf2daaae54e6f6bd065ac639093608b262de9c2fc65a9d3c400fee5`)
- Verified `stateRoot`: `sha256-3c5aa3011dbe8c967cbefbb4a01fd8899d676fa98dfc320a9fb1666bb74a5225`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/crossplane-compositions-provider-config-ops-pack/build.mjs
node examples/crossplane-compositions-provider-config-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
