# DVC Data Version Control Remote Caching, Reproducible dvc.yaml Pipelines & Git Hygiene Knowledge Pack

Original Apache-2.0 engineering runbook covering DVC S3/GCS remote caches, deterministic dvc.yaml stage DAGs, params.yaml experiment tracking, and CI garbage collection.

## Included Skills
- `reproducible-dvc-yaml-stage-dags` - Deterministic dvc.yaml Stage Graphs & Param Tracking
- `remote-cache-credentials-and-pull-scoping` - Credential-Free Remote Config & Scoped Artifact Pulls
- `safe-dvc-gc-and-cloud-versioning` - Safe Remote Garbage Collection & Tag Preservation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: b6cb367dbc2cb5b67c839123196fb26251e48cf8e04bdb3c7fe99ed57655db07`)
- Verified `stateRoot`: `sha256-73ceecd1aab3b8ef9dd34d27ee0e0f0b50483b7052a5a8d6c9f46ee7fa77b80c`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/dvc-data-versioning-pipeline-dags-pack/build.mjs
node examples/dvc-data-versioning-pipeline-dags-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
