---
name: hydra-jwk-rotation-and-pairwise-subjects
description: Rotate signing keys cleanly without invalidating active sessions.
---
# Hydra Automated JWK Rotation & Token Introspection Caching

## Operational Guidance
- Rotate Ory Hydra hydra.openid.id-token and hydra.jwt.access-token JWK sets on a scheduled cadence while keeping previous public keys published until max token TTL expires.
- Keep Hydra Admin API strictly private on an internal mesh and validate audience/scope claims on every downstream resource server.
