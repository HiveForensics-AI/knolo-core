# Ory Oathkeeper Zero-Trust Identity Proxy, Access Rules, JWT Mutators & JWKS Rotation Knowledge Pack

Original Apache-2.0 engineering runbook covering Ory Oathkeeper access rule matching, cookie_session/oauth2_introspection authenticators, id_token JWT mutators, and JWKS key rotation.

## Included Skills
- `access-rule-regex-anchoring-and-precedence` - Anchored Oathkeeper Access Rules & Header Spoofing Prevention
- `id-token-mutator-and-jwks-rotation` - Internal ID-Token JWT Minting & Zero-Downtime JWKS Rotation
- `decision-api-integration-with-ingress` - Decision API Mode Behind Envoy/NGINX & Upstream Resilience

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 689b9d310b2f7c74a17bb0ab3180aee72a6aebced2c74bad42361ce0749eead0`)
- Verified `stateRoot`: `sha256-27812b99efe66afdcdd239e48a1425a6c1270de55d5309754e58238ed9d4f10d`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/ory-oathkeeper-zero-trust-identity-proxy-pack/build.mjs
node examples/ory-oathkeeper-zero-trust-identity-proxy-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
