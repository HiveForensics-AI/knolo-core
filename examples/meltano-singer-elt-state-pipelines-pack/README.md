# Meltano Singer ELT Pipelines, Incremental Bookmark State & Schema Evolution Knowledge Pack

Original Apache-2.0 engineering runbook covering Meltano tap/target lockfiles, incremental replication state backends, mapper PII masking, and CI pipeline testing.

## Included Skills
- `pinned-lockfiles-and-environment-separation` - Pinned Singer Plugin Lockfiles & Environment Isolation
- `incremental-state-backends-and-backfills` - Durable State Backends & Safe Bookmark Recovery
- `stream-maps-pii-hashing-and-schema-drift` - In-Flight Stream-Map PII Hashing & Schema-Drift Guardrails

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 19356bc1e355c4a20b9321a32e6f7756bcc33ae88711b95ea7723abaa67cc134`)
- Verified `stateRoot`: `sha256-3c48c12cdb184d47b38da4bb6261e2b4b5e335d54696baf0e2ed42bddfafa317`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/meltano-singer-elt-state-pipelines-pack/build.mjs
node examples/meltano-singer-elt-state-pipelines-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
