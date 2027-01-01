# OpenTofu & Terraform Remote State Locking, Encryption & Drift Detection Pack

Original Apache-2.0 engineering runbook covering OpenTofu client-side state encryption, S3 native/DynamoDB locking, blast-radius state splitting, and plan-apply CI.

## Included Skills
- `state-encryption-and-blast-radius-splitting` - State Encryption, Locking & Layered State Isolation
- `plan-artifact-and-drift-reconciliation` - Saved Plan Artifacts & Scheduled Drift Detection

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 840e97f68300df54bf07d18d54e112932a4dfefd563ec171d56880dbd17698d6`)
- Verified `stateRoot`: `sha256-252006e63ff3ce0287daf75c634ae73f3d76f27cbada3a29bf813ab83a71df72`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/terraform-opentofu-state-locking-drift-ops-pack/build.mjs
node examples/terraform-opentofu-state-locking-drift-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
