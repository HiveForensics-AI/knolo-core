# Atlas HCL Declarative Database Schema Migrations, Dev-Database Linting, Drift Detection & CI/CD Approvals Pack

Original Apache-2.0 engineering runbook covering Atlas declarative HCL schemas, atlas migrate lint destructive-change checks, versioned checksums, and Kubernetes/CI rollout gates.

## Included Skills
- `dev-database-diffing-and-checksum-integrity` - Deterministic atlas migrate diff & Checksum Integrity
- `automated-migration-linting-for-destructive-changes` - Automated Destructive-Change & Lock Linting in CI
- `schema-drift-detection-and-transactional-apply` - Drift Detection & Controlled Production Apply Modes

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 51f48a351273c39ea543caa0049e961189e61ff727562a2bd4e814f14491fc1a`)
- Verified `stateRoot`: `sha256-fedaece5b489b70ba89fb266ea16d25c456cbafb09402a3bee1f68ab524caeb8`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/atlas-hcl-declarative-schema-migrations-pack/build.mjs
node examples/atlas-hcl-declarative-schema-migrations-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
