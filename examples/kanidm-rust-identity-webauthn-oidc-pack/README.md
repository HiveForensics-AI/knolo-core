# Kanidm Rust Identity Provider, Passkey/WebAuthn Enforcement, OAuth2/OIDC & Replication Knowledge Pack

Original Apache-2.0 engineering runbook covering Kanidm passwordless WebAuthn/Passkey enrollment, OIDC scope-map RBAC, mTLS database replication, and online backups.

## Included Skills
- `passkey-webauthn-and-admin-separation` - Passwordless Passkey Hygiene & Break-Glass Admin Isolation
- `oidc-scope-maps-and-pkce-clients` - Strict OAuth2/OIDC Scope Maps & PKCE Client Hardening
- `replication-tls-and-online-backups` - Kanidm Supplier/Consumer Replication & Online Backup Drills

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 8fc62ceed5fe6ccbaf227a29f3c1d15ae9b7f0fb8526b137e6f1e2d203f3a8ff`)
- Verified `stateRoot`: `sha256-c516765e5759b125f73e4b38d60abfe7383b69444f066913497668a81bc416bb`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kanidm-rust-identity-webauthn-oidc-pack/build.mjs
node examples/kanidm-rust-identity-webauthn-oidc-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
