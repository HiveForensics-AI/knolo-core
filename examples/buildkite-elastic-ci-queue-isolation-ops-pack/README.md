# Buildkite Elastic CI Queue Isolation, Dynamic Pipelines & Signed Steps Pack

Original Apache-2.0 engineering runbook covering Buildkite agent queue separation, signed dynamic pipeline uploads, spot instance lifecycle, and S3 artifact encryption.

## Included Skills
- `signed-pipelines-and-queue-boundaries` - Cryptographically Signed Pipeline Uploads & Least-Privilege Queues
- `spot-scaling-and-fast-checkout-mirrors` - Elastic Spot Scaling & Local Git Mirror Caching

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 644ad8d8f5a800e3a5de28479ca0089dc96e340def5128652cef8303841ff575`)
- Verified `stateRoot`: `sha256-7925d30d53b5f5f49844d7c8d5a3c26c972af848b4d3ca49a18db95008e7aba9`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/buildkite-elastic-ci-queue-isolation-ops-pack/build.mjs
node examples/buildkite-elastic-ci-queue-isolation-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
