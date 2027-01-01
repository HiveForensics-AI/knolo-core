# Ory Hydra OAuth2/OIDC & Kratos Identity Hardening, JWK Rotation & Webhooks Pack

Original Apache-2.0 engineering runbook covering Ory Hydra JWK key rotation, Kratos self-service flows, CSRF cookie domain isolation, and PostgreSQL pooling.

## Included Skills
- `hydra-jwk-rotation-and-pairwise-subjects` - Hydra Automated JWK Rotation & Token Introspection Caching
- `kratos-session-cookies-and-webhooks` - Kratos Session Cookie Security & Async Identity Webhooks

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: a6c792e49a4b9d430d2763b50e8d92f20015344ea37ed4072e2d37aae5c6c214`)
- Verified `stateRoot`: `sha256-f92af216b2f7f2e42f59c5b454c8669be5162a58f9eb265f919895ff97ec1973`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/ory-hydra-kratos-oauth2-zero-trust-ops-pack/build.mjs
node examples/ory-hydra-kratos-oauth2-zero-trust-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
