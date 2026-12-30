# ZITADEL Multi-Tenant OIDC, Passkeys/WebAuthn & Event-Sourced IAM Operations Knowledge Pack

Original Apache-2.0 engineering runbook covering ZITADEL organization isolation, PKCE/JWT-profile machine auth, passkey/WebAuthn policies, and event-store projection health.

## Included Skills
- `multi-tenant-org-and-project-grants` - ZITADEL Organization Isolation & Project Role Grants
- `pkce-and-jwt-profile-machine-auth` - Zero-Secret PKCE & Signed JWT-Profile Service Authentication
- `event-store-projections-and-backup` - Event-Store Projection Health & Passkey Origin Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 23239df7baabd6f094bf8b82bf244e9cdc0928548988f1ddd9650b1663aed0c1`)
- Verified `stateRoot`: `sha256-c8cd47a73f1ec2fcec48b460958d1bd2512247c25cadcca1b1b6ff59f8f5ff22`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/zitadel-oidc-passkeys-multi-tenant-pack/build.mjs
node examples/zitadel-oidc-passkeys-multi-tenant-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
