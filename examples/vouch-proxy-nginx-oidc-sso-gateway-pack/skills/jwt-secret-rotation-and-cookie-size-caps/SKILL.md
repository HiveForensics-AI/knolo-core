---
name: jwt-secret-rotation-and-cookie-size-caps
description: Keep Vouch JWT cookies compact under the 4 KiB browser limit and rotate jwt.secret cleanly.
---
# Cookie Size Limits, Claim Filtering & Secret Management

## Operational Guidance
- Enable jwt.compress: true and restrict headers.claims strictly to required fields (email, groups) so bloated OIDC group lists never exceed browser 4096-byte cookie limits and cause infinite login loops.
- Store vouch.jwt.secret and OAuth client_secret in Kubernetes Secrets or Vault rather than plaintext config.yml files checked into Git.
