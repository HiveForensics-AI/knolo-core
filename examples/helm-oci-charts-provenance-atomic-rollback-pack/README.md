# CNCF Helm OCI Chart Provenance, JSON Schema Validation & Atomic Rollbacks Pack

Original Apache-2.0 engineering runbook covering Helm values.schema.json validation, OCI registry signing, --atomic upgrades, and secret-driver sizing.

## Included Skills
- `values-schema-and-oci-signing` - Strict values.schema.json Guards & Signed OCI Chart Releases
- `atomic-upgrades-and-release-history-caps` - Atomic Rollbacks, Hooks & Release Secret History Caps

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 01707f784a5f9691758424cdbe2c32b01c45437a5ed2cad8f8b9170f2828d8af`)
- Verified `stateRoot`: `sha256-2abd2fdda4ba7d71ea871dd8627516fcbb6f8f4c1b5ef171f381f05d9b72270a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/helm-oci-charts-provenance-atomic-rollback-pack/build.mjs
node examples/helm-oci-charts-provenance-atomic-rollback-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
