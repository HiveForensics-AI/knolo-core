# HashiCorp Vault Integrated Raft Storage, KMS Auto-Unseal & Short-Lived PKI Pack

Original Apache-2.0 engineering runbook covering Vault Raft autopilot, Cloud KMS auto-unseal, dynamic database credentials, and intermediate PKI rotation.

## Included Skills
- `raft-storage-and-kms-autounseal` - Integrated Raft Autopilot & Cloud KMS Auto-Unseal
- `dynamic-secrets-and-pki-ttl-limits` - Dynamic DB Leases & Short-Lived PKI Certificates

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: ade59975c7eb4408f715df996e70605a34142738d856ab7b5e9bc3f6d7599483`)
- Verified `stateRoot`: `sha256-0837454f93b9ea3fff39b476dd220203e71a8adacaf3e9906d381cac11437c15`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/hashicorp-vault-raft-autounseal-pki-ops-pack/build.mjs
node examples/hashicorp-vault-raft-autounseal-pki-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
