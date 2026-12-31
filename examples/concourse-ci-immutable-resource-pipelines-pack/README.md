# Concourse CI Immutable Resource Pipelines, Worker Baggageclaim Tuning, Vault Credential Manager & Fly Operations Pack

Original Apache-2.0 engineering runbook covering Concourse CI declarative fly pipelines, check-interval throttling, HashiCorp Vault secret injection, and worker container/volume GC.

## Included Skills
- `vault-credential-manager-and-team-rbac` - Vault Per-Team Secret Paths & Concourse RBAC Isolation
- `resource-check-throttling-and-version-pinning` - Resource Check-Interval Hygiene & Digest-Pinned Resource Types
- `worker-baggageclaim-overlay-and-gc-monitoring` - Worker Volume Garbage Collection & Graceful Land/Retire

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: bbe67333ec0a0d976be50743e3d107f5a108ffc78977e6acbccbe1e037b01cbc`)
- Verified `stateRoot`: `sha256-4305383492b716a664a5abe560f73bfa3d9c1d3b9ac2a6d2d93434afe6f04144`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/concourse-ci-immutable-resource-pipelines-pack/build.mjs
node examples/concourse-ci-immutable-resource-pipelines-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
