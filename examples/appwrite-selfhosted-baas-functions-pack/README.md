# Appwrite Self-Hosted BaaS Permissions, Isolated Function Runtimes, MariaDB/Redis Scaling & Backups Knowledge Pack

Original Apache-2.0 engineering runbook covering Appwrite document-level permissions, OpenRuntimes sandbox limits, MariaDB/Redis HA persistence, and S3 storage.

## Included Skills
- `document-permissions-and-api-key-scoping` - Appwrite Document-Level Permissions & Scoped API Keys
- `openruntimes-sandbox-and-worker-scaling` - OpenRuntimes Resource Guardrails & Queue Worker Scaling
- `openssl-key-escrow-and-s3-storage` - Immutable OpenSSL Key Escrow & S3 Storage Offload

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: fe66dc901ee5219154a59ea49448a06a92d24ba956c353268751f83bc1924450`)
- Verified `stateRoot`: `sha256-530bc1979893bbd3ce89b84397a88c9a60383c0301a50cf9cfc170414d76e3f0`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/appwrite-selfhosted-baas-functions-pack/build.mjs
node examples/appwrite-selfhosted-baas-functions-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
