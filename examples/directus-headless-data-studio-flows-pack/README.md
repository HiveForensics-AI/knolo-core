# Directus Headless Data Platform, Granular RBAC Policies, Redis Caching & Flows Operations Knowledge Pack

Original Apache-2.0 engineering runbook covering Directus schema snapshots in Git, least-privilege Access Policies, Redis horizontal caching, and S3 storage adapters.

## Included Skills
- `schema-snapshots-and-gitops-promotion` - Declarative Directus Schema Snapshots & CI Promotion
- `access-policies-and-public-role-hardening` - Granular Access Policies & Row-Level Permission Guardrails
- `s3-assets-and-flows-execution-caps` - S3 Asset Offload, Transform Limits & Safe Directus Flows

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: d7887b957ee16e5cdaa71990f66e4cbd90ec4cfff29def9bc0140e2229b863f0`)
- Verified `stateRoot`: `sha256-f5456c6c7857a75abc3ebb2e405b96ceeb96ecd42edfb3191d4ec0084ac23069`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/directus-headless-data-studio-flows-pack/build.mjs
node examples/directus-headless-data-studio-flows-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
