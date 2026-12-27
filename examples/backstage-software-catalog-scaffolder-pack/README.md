# Backstage Software Catalog catalog-info.yaml, Golden Paths & TechDocs CI Knowledge Pack

Internal Developer Platform (IDP) standards for Backstage entity ownership validation, idempotent Scaffolder Golden Paths, and CI-built TechDocs.

## Included Skills
- `backstage-catalog-ownership-and-validation` - Mandatory spec.owner, Lifecycle Hygiene & CI catalog-info.yaml Validation
- `backstage-scaffolder-golden-paths` - Opinionated Scaffolder Golden Paths, Least-Privilege Tokens & Dry-Run Testing
- `backstage-techdocs-ci-and-permission-framework` - Recommended CI TechDocs Builds (techdocs.builder=external), S3 Storage & RBAC

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 66e0d36fa592a53b98a59455a50f0773a2cef979125b4e01401dc8e17b02f1f6`)
- Verified `stateRoot`: `sha256-8c4b84b4741d8510c8f24b41a007c329c176dcb0b5018b53b772c5fe3c6c3bf8`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/backstage-software-catalog-scaffolder-pack/build.mjs
node examples/backstage-software-catalog-scaffolder-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
