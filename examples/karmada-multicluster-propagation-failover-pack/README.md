# CNCF Karmada Multi-Cluster PropagationPolicy, OverridePolicy & Automated Failover Knowledge Pack

Original Apache-2.0 engineering runbook covering Karmada Push vs Pull member registration, Duplicated/Divided PropagationPolicies, OverridePolicies, and failover eviction.

## Included Skills
- `push-vs-pull-clusters-and-propagation-policies` - Karmada Push vs Pull Registration & PropagationPolicy Design
- `override-policies-and-region-customization` - Declarative OverridePolicies for Region-Specific Customization
- `cluster-failover-and-graceful-eviction` - Failover Eviction Tuning & Split-Brain Flap Prevention

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 22ec06a7d3865903d1f62c79faaae4d8a5667bea9d57a621acacd6e56e27778d`)
- Verified `stateRoot`: `sha256-9c93f11f78f9d36e1f76a35b03c0145f3c0bed5a35dfbf5842c40b946cc1ca81`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/karmada-multicluster-propagation-failover-pack/build.mjs
node examples/karmada-multicluster-propagation-failover-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
