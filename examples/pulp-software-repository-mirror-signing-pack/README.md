# Pulp 3 Enterprise Package Repository, Mirror Syncing, Publication Snapshots & GPG/Cosign Signing Knowledge Pack

Original Apache-2.0 engineering runbook covering Pulp 3 RPM/DEB/PyPI/OCI mirror syncs, immutable RepositoryVersions, S3 artifact storage, and content-guard RBAC.

## Included Skills
- `immutable-repository-versions-and-staged-promotion` - Immutable Pulp RepositoryVersions & Deterministic Promotion
- `metadata-signing-services-and-content-guards` - Automated Repository Metadata Signing & ContentGuard RBAC
- `orphan-cleanup-and-worker-concurrency` - Orphan Cleanup Scheduling & Worker/Database Scaling

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 3b483228aab6fa072267e4f138c3bea793cc32a75dfe71ec9c37ec0ddf8dbe1b`)
- Verified `stateRoot`: `sha256-01bccd49d65517458daa4431fd05ce2ba8cad17d796f01de412ea45add63f3bb`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/pulp-software-repository-mirror-signing-pack/build.mjs
node examples/pulp-software-repository-mirror-signing-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
