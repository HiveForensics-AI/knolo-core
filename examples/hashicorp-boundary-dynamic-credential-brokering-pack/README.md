# HashiCorp Boundary Dynamic Credential Brokering, Worker Mesh & Vault Integration Knowledge Pack

Original Apache-2.0 engineering runbook covering HashiCorp Boundary scopes/targets, multi-hop PKI worker ingress/egress routing, and Vault dynamic credential injection.

## Included Skills
- `scopes-host-catalogs-and-least-privilege-grants` - Boundary Scope Hierarchy, Dynamic Host Catalogs & Grants
- `multi-hop-pki-workers-and-kms-seals` - Multi-Hop PKI Workers & KMS Key Isolation
- `vault-credential-store-and-session-revocation` - Vault Dynamic Credential Brokering & Automatic Lease Revocation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: f76ec66fdf00a35b88ac54eaf73435028d2d96ac001ca2d86da8c7ce7ba3fc5c`)
- Verified `stateRoot`: `sha256-8309cc1c2c4392a99d45b607b6fa54afa126377a3c9e4e977c161d907e93364a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/hashicorp-boundary-dynamic-credential-brokering-pack/build.mjs
node examples/hashicorp-boundary-dynamic-credential-brokering-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
