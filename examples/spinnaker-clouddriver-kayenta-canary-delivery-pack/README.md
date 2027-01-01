# Spinnaker Continuous Delivery, Clouddriver Caching, Kayenta Canary Analysis & Pipelines Pack

Original Apache-2.0 engineering runbook covering Spinnaker Clouddriver/Orca scaling, Kayenta automated canary scoring, Fiat RBAC, and versioned Dinghy/Spin pipelines.

## Included Skills
- `clouddriver-sharding-and-sql-backend` - Clouddriver Account Sharding & SQL Backend Tuning
- `kayenta-canary-metrics-and-judges` - Kayenta Automated Canary Analysis & Mann-Whitney Scoring
- `fiat-rbac-and-pipeline-as-code` - Fiat Service Account RBAC & Pipeline-as-Code

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: c793b739070303e8515aa69f393c2f867155dce34eeac15b551e14badd9bc69a`)
- Verified `stateRoot`: `sha256-c1f2d8e24329e9ea90b71d79b46acdf0158e134fe2724a6427f4dc520e238412`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/spinnaker-clouddriver-kayenta-canary-delivery-pack/build.mjs
node examples/spinnaker-clouddriver-kayenta-canary-delivery-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
