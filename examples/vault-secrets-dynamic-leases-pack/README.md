# HashiCorp Vault Dynamic Secrets, Raft Autopilot & Token Hardening Knowledge Pack

Apache-2.0 security operations reference pack for Vault Raft Integrated Storage, dynamic database/PKI leases, AppRole/OIDC auth, and policy least privilege.

## Included Skills
- `vault-dynamic-leases-pki` - Vault DynamicLeaseRotation, Database Credentials & Short-Lived PKI
- `vault-auth-policies-audit` - Vault Auth Methods, Least-Privilege ACL Policies & Audit Devices
- `vault-raft-autopilot-unseal` - Vault Raft Integrated Storage, Auto-Unseal & Snapshot Recovery

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 19ef3c02961a12f7663aee31eac0f2dca186b0730bc5fa158fabdaddc0aeb68f`)
- Verified `stateRoot`: `sha256-fa2e02b8e85a57c2c19c409aaa65d9ba28a0a62d3a1926679c78c906c7932265`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/vault-secrets-dynamic-leases-pack/build.mjs
node examples/vault-secrets-dynamic-leases-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
