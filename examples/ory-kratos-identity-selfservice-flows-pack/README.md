# Ory Kratos Headless Identity, Self-Service Flows, WebAuthn & Webhook Hardening Knowledge Pack

Original Apache-2.0 engineering runbook covering Ory Kratos JSON identity schemas, browser/native CSRF flow cookies, WebAuthn/TOTP MFA enforcement, and transactional registration webhooks.

## Included Skills
- `identity-schema-versioning-and-migrations` - Immutable Kratos Identity Schemas & Safe SQL Migrations
- `selfservice-flow-cookies-and-return-to-allowlist` - Self-Service Flow Cookies, CSRF Alignment & Open-Redirect Defense
- `aal2-mfa-and-interrupting-webhooks` - AAL2 Step-Up Policies & Bounded Kratos Action Webhooks

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: f541a38bf2eb3c524e99591f5076379a7f61718f3cefb2eb62dd4c9f49e0f7e8`)
- Verified `stateRoot`: `sha256-42d69cefef2e77df0abb2dfc7bc7d964c9bba5091a64201ce0d2d50867d94ab7`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/ory-kratos-identity-selfservice-flows-pack/build.mjs
node examples/ory-kratos-identity-selfservice-flows-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
