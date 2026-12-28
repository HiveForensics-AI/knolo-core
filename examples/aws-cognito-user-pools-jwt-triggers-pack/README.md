# AWS Cognito User Pools id_token vs access_token, Pre-Token Triggers & App Client Security Knowledge Pack

AWS identity engineering for Cognito User Pool token separation, Pre-Token Generation v2 scopes, public vs confidential clients, and brute-force protection.

## Included Skills
- `cognito-access-vs-id-token-validation` - Authorizing APIs with access_token (token_use=access), aws-jwt-verify & Scope Checks
- `cognito-app-clients-and-user-enumeration` - PreventUserExistenceErrors, Separate SPA vs M2M Clients & MFA Enforcement
- `cognito-lambda-triggers-and-immutable-attrs` - Fast Idempotent Lambda Triggers (<5s), Pre-Token Generation v2 & Immutable Schema Planning

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: ab35d0b7fadebe947a3d16b8e2b546c67c864a4ea85e52a331121002a1c529d3`)
- Verified `stateRoot`: `sha256-074c9a2945ce779c9bfd690f4bb390aac26698100a66053bb5d9129d480acbc3`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/aws-cognito-user-pools-jwt-triggers-pack/build.mjs
node examples/aws-cognito-user-pools-jwt-triggers-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
