# Huly Self-Hosted Engineering Workspace, MongoDB/CockroachDB, MinIO Storage & Elastic/Transactor Scaling Pack

Original Apache-2.0 engineering runbook covering Huly container version pinning, CockroachDB/PostgreSQL + MinIO + Redpanda backups, reverse-proxy WebSockets, and resource sizing.

## Included Skills
- `pinned-releases-and-multi-store-backups` - Pinned Huly Releases & Coordinated Multi-Store Backups
- `websocket-proxy-headers-and-transactor-sizing` - Reverse Proxy WebSockets & Transactor Memory Sizing
- `registration-lockdown-and-s3-lifecycle-hygiene` - Workspace Registration Controls & Disk Capacity Guardrails

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 4d67c7f36e8a01cbeec4eeb893a7a9330da363299529570445ac2a8099396564`)
- Verified `stateRoot`: `sha256-7fc28ff650a1fda9396ffd90c8d40d733731b62e661a6c6421d61af8d13ebdd3`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/huly-selfhosted-workspace-mongodb-minio-ops-pack/build.mjs
node examples/huly-selfhosted-workspace-mongodb-minio-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
