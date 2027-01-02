---
name: cognito-access-vs-id-token-validation
description: Prevent token-confusion bugs in AWS Cognito by validating token_use='access', client_id, and issuer via aws-jwt-verify on backend APIs.
---
# AWS Cognito Token Validation Standards

## Token Verification Rules
- Authorize backend REST/GraphQL APIs using the Cognito **`access_token`** (checking `token_use === 'access'`, `client_id`, `iss`, and `scope` / `cognito:groups`) rather than treating `id_token` as an API authorization credential in `cognito`.
- Use official `aws-jwt-verify` (with built-in local JWKS caching) rather than rolling custom JWT parsers or calling `GetUser` on every API request.
- Keep `AccessTokenValidity` short (`15–60 min`) and enable **Refresh Token Rotation** / revocation (`RevokeToken`) on logout so stolen tokens have narrow blast radius.
