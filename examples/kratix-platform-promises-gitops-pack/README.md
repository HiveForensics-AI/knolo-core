# Syntasso Kratix Internal Developer Platform Promises, Multi-Cluster Destinations & Pipeline Workflows Knowledge Pack

Original Apache-2.0 engineering runbook covering Kratix Promise API design, idempotent configure/delete workflow containers, StateStore GitOps delivery, and Destination matching.

## Included Skills
- `promise-api-contracts-and-idempotent-pipelines` - Clean Kratix Promise APIs & Idempotent Workflow Pipelines
- `destination-scheduling-and-statestores` - Label-Driven Destination Scheduling & GitOps StateStores
- `promise-versioning-and-workflow-testing` - Offline Promise Pipeline Testing & Backward-Compatible Upgrades

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 23bedc36a298aadd858ae17256345c8437cdc78fe7468d6b95eeabc467fb099d`)
- Verified `stateRoot`: `sha256-1a52ea2ff0a52673bbc3b5fb97db804faa2bac80e1132965af530cccc40ae9e4`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kratix-platform-promises-gitops-pack/build.mjs
node examples/kratix-platform-promises-gitops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
