# Apache Polaris Iceberg REST Catalog, Credential Vending & Principal Role RBAC Knowledge Pack

Original Apache-2.0 engineering runbook covering Apache Polaris multi-engine Iceberg REST catalogs, short-lived S3/GCS credential vending, and RBAC privilege hierarchy.

## Included Skills
- `credential-vending-and-storage-configs` - Polaris Credential Vending & Scoped Object-Storage Boundaries
- `principal-and-catalog-role-rbac` - Two-Layer Principal-Role & Catalog-Role RBAC Hygiene
- `metastore-ha-and-snapshot-governance` - Transactional Metastore Persistence & Snapshot Governance

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 4d43a09ac223c57ef58856fd1da805ac94050bab8725daaa902f19b5e15eb6ef`)
- Verified `stateRoot`: `sha256-13eb578165ab59b3f9246980acc42a43b07757a28c54fb05c938c3795670848a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/polaris-iceberg-rest-catalog-rbac-pack/build.mjs
node examples/polaris-iceberg-rest-catalog-rbac-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
