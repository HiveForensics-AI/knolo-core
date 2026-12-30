---
name: upstream-jwt-attestation-verification
description: Verify X-Pomerium-Jwt-Assertion signatures via JWKS on backend apps so identity headers cannot be spoofed.
---
# Cryptographic Upstream JWT Verification & Network Isolation

## Operational Guidance
- Configure pass_identity_headers=true and have every upstream service verify the ES256 signature, issuer, audience, and expiry of X-Pomerium-Jwt-Assertion against Pomerium /.well-known/jwks.json.
- Enforce mTLS or Kubernetes NetworkPolicy between Pomerium Proxy and upstream pods so attackers on the cluster network cannot bypass Pomerium and forge raw X-Pomerium-Claim headers.
