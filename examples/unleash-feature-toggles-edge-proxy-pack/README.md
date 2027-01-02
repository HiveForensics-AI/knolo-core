# Unleash Feature Toggles, Unleash Edge Caching & Gradual Rollout Knowledge Pack

Original Apache-2.0 engineering runbook covering Unleash Edge multi-region proxy architecture, stickiness seed consistency, custom strategy constraints, and bootstrapped fallbacks.

## Included Skills
- `unleash-edge-and-token-scoping` - Unleash Edge Proxy Scaling, Environment Tokens & Bootstrap Files
- `gradual-rollout-stickiness-and-variants` - Gradual Rollout Stickiness, GroupId Seeds & Dependent Features
- `impression-data-and-change-requests` - Impression Events, Production Change Requests & Archive Audits

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 1fc1cc32d052f6234dce642b044205e7145f76a11d3208955d87cfbc8215c6da`)
- Verified `stateRoot`: `sha256-00dddda4e61d26225eeda765a72d82936207c69c8de523b8359422958f100f7c`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/unleash-feature-toggles-edge-proxy-pack/build.mjs
node examples/unleash-feature-toggles-edge-proxy-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
