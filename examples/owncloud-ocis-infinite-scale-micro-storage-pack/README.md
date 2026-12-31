# ownCloud Infinite Scale (oCIS) Go Microservices, DecomposedFS/S3NG Storage, OIDC IdP & Antivirus Scanning Pack

Original Apache-2.0 engineering runbook covering ownCloud oCIS stateless Go runtime, S3NG blob storage, external OIDC integration, and ClamAV/Spaces quota governance.

## Included Skills
- `decomposedfs-s3ng-and-consistent-backups` - DecomposedFS Metadata + S3NG Blobs & Consistent Backups
- `external-oidc-idp-and-spaces-quotas` - External OIDC Integration & Project Spaces Governance
- `clamav-postprocessing-and-nats-jetstream-ha` - Async ClamAV Scanning, NATS JetStream & Search Indexing

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: bb34ee95ac88ec5dc7c2ef7969f89fd382781021dae5b85f98ff01a2e6c37379`)
- Verified `stateRoot`: `sha256-2cc8324e0719090257ba3a21cc7afe0faf15d81f7129daa220e049a3a9fdcac2`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/owncloud-ocis-infinite-scale-micro-storage-pack/build.mjs
node examples/owncloud-ocis-infinite-scale-micro-storage-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
