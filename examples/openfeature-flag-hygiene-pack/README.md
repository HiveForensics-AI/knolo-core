# OpenFeature & LaunchDarkly Flag Lifecycle, Safe Fallbacks & Stale-Flag Cleanup Knowledge Pack

Feature-management engineering for vendor-neutral OpenFeature SDKs, fail-safe default values, deterministic sticky bucketing, and automated stale-flag retirement.

## Included Skills
- `openfeature-safe-defaults-and-provider-resilience` - Fail-Safe Defaults, Local/Relay Evaluation & Zero-Latency Flag Reads
- `openfeature-flag-types-and-stale-cleanup` - Separating Release vs Ops Kill-Switches, Ownership Metadata & Stale-Flag Expiry
- `openfeature-testing-and-audit-trails` - Testing Both Flag States, Avoiding Flag-Driven DB Migrations & Change Audit Logs

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 1d3de3514e0fba24b92ed21386809a1b978dad0a55a47c23accdd449a89b3268`)
- Verified `stateRoot`: `sha256-fc6682ef1128120db7119188e10e1f527fe55dbc967271278dbced0946808df6`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/openfeature-flag-hygiene-pack/build.mjs
node examples/openfeature-flag-hygiene-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
