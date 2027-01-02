# Authelia & Authentik Forward-Auth Proxy Guards, Duo/WebAuthn 2FA & Header Trust Knowledge Pack

Self-hosted SSO and reverse-proxy authentication engineering for Authelia/Authentik ForwardAuth headers, Redis session persistence, WebAuthn 2FA, and OIDC clients.

## Included Skills
- `authelia-authentik-forward-auth-header-trust` - Strict Proxy Header Stripping, Remote-User Trust Boundaries & Avoiding Auth Bypass
- `authelia-authentik-sessions-and-2fa` - Redis Session Persistence, WebAuthn/TOTP 2FA Policies & Regulation Brute-Force Bans
- `authelia-authentik-oidc-and-upgrades` - PKCE-Enforced OIDC Clients, Argon2id Password Hashing & Pre-Upgrade Config Validation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: c648460162ae9df8d8fd4d5af800699ff0a5094a87cafd19e53c9bece3ca1e99`)
- Verified `stateRoot`: `sha256-a80d10051fc63dfe047e98d101d1dabf3fe7de4696c87b63de88ab9fcd76ae82`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/authelia-authentik-forward-auth-pack/build.mjs
node examples/authelia-authentik-forward-auth-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
