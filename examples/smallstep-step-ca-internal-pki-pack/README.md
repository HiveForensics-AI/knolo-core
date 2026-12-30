# Smallstep step-ca Internal PKI, Short-Lived ACME/SSH Certs & YubiKey Root Protection Knowledge Pack

Original Apache-2.0 engineering runbook covering step-ca offline root / online intermediate PKI, internal ACME and OIDC provisioners, SSH host/user certs, and automated renewal.

## Included Skills
- `offline-root-and-provisioner-scoping` - Offline Root Separation & Scoped step-ca Provisioners
- `short-lived-ssh-certificates` - Short-Lived SSH User & Host Certificates with step-ca
- `automated-renewal-and-passive-revocation` - Zero-Downtime Certificate Renewal & Passive Revocation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 4c9d45cd8c7ed57d7f0ec5b51bc3047a8af37b80003ef3c72731cf07cd9c49be`)
- Verified `stateRoot`: `sha256-7dec227c6d2885e85aaa233d9a7c6753af96fe6db0977d100f38c8564b7ef700`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/smallstep-step-ca-internal-pki-pack/build.mjs
node examples/smallstep-step-ca-internal-pki-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
