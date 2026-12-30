# Baserow Self-Hosted Collaborative Database, PostgreSQL/Celery Worker Scaling & S3 Media Operations Knowledge Pack

Original Apache-2.0 engineering runbook covering Baserow multi-service Docker/K8s split (backend, web-frontend, celery, celery-export), Redis pub/sub, and S3 uploads.

## Included Skills
- `multi-service-deployment-split` - Production Multi-Service Split & Dedicated Export Workers
- `s3-media-and-secret-key-escrow` - S3 Media Offload & Immutable Cryptographic Key Escrow
- `database-tokens-and-upgrade-backups` - Table-Scoped Database Tokens & Safe Minor-Version Upgrades

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 9511e50735cd0099ffd82f946561681ec2fe74ddcc55dfdaf89e09e02ba50233`)
- Verified `stateRoot`: `sha256-d91ec7c6eb55363d8ab668dd007485ba9f5257beb95db33848d933fa445e2645`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/baserow-postgres-celery-nocode-ops-pack/build.mjs
node examples/baserow-postgres-celery-nocode-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
