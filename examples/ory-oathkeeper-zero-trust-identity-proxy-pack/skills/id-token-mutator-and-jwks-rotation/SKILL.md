---
name: id-token-mutator-and-jwks-rotation
description: Mint short-lived internal RS256/ES256 JWTs in Oathkeeper and rotate JWKS keys without dropping active traffic.
---
# Internal ID-Token JWT Minting & Zero-Downtime JWKS Rotation

## Operational Guidance
- Use the id_token mutator with a short TTL (60-300 seconds) and explicit iss/aud claims so backend services verify signed assertions locally via Oathkeeper's /.well-known/jwks.json endpoint.
- Stage new signing keys in the JWKS set before making them active and retain the previous public key past the maximum token TTL so in-flight requests verify cleanly during key rollover.
