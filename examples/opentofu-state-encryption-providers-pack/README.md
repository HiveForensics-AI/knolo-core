# OpenTofu Client-Side State Encryption, Provider Mirroring & Drift Reconciliation Knowledge Pack

Original Apache-2.0 engineering runbook covering OpenTofu native AES-GCM state/plan encryption with KMS key rotation, air-gapped registry mirrors, and safe import/moved refactors.

## Included Skills
- `client-side-state-and-plan-encryption` - Native OpenTofu State & Plan Encryption Key Rotation
- `provider-lockfile-and-filesystem-mirror` - Multi-Platform Lockfiles & Deterministic Provider Mirrors
- `declarative-moved-and-import-refactors` - Zero-Downtime Module Refactors with Moved & Removed Blocks

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 8c664f3759ac0c8bb61469f0169c551446dc529ce6f9961c02a28fe68e01bce0`)
- Verified `stateRoot`: `sha256-a08be99d6e273dd3746272227c7a960199b65a01f1524cb139dfc01ac5ce555d`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/opentofu-state-encryption-providers-pack/build.mjs
node examples/opentofu-state-encryption-providers-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
