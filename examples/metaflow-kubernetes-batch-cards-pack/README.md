# Metaflow Python ML Workflows, @kubernetes/@batch Compute Scaling & Artifact Cards Knowledge Pack

Original Apache-2.0 engineering runbook covering Metaflow immutable S3 datastores, @conda/@pypi environment pinning, @retry/@catch resilience, and Argo production deploys.

## Included Skills
- `immutable-datastore-and-environment-pinning` - Content-Addressed Datastores & Hermetic @pypi/@conda Pinning
- `remote-compute-foreach-and-retry-hygiene` - Bounded Foreach Fanouts & Step-Level Fault Tolerance
- `production-argo-scheduling-and-cards` - Isolated @project Production Deploys & Automated @card Audits

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 303132b77121c32626dbdc839556d968415b5d8896d77d3716907f4e188fc1e5`)
- Verified `stateRoot`: `sha256-a030f1ed9dab2dbb474bf7c33b24c41103eba587b764a371a0184a7f03d6d92a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/metaflow-kubernetes-batch-cards-pack/build.mjs
node examples/metaflow-kubernetes-batch-cards-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
