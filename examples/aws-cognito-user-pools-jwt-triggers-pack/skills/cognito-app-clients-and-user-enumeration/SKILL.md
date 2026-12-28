---
name: cognito-app-clients-and-user-enumeration
description: Harden AWS Cognito User Pools against account enumeration, credential stuffing, and misconfigured OAuth flows.
---
# User Pool Hardening & Client Separation

## Security Controls
- Always enable `PreventUserExistenceErrors: ENABLED` on every Cognito App Client so `SignIn` and `ForgotPassword` responses never leak whether an email address is registered.
- Separate public browser/mobile App Clients (no client secret, **Authorization Code + PKCE** only—never Implicit grant!) from backend server-to-server M2M clients (`client_credentials` flow with explicit Resource Server scopes).
- Disable `ALLOW_USER_PASSWORD_AUTH` unless legacy clients require it (prefer `ALLOW_USER_SRP_AUTH` or Hosted UI OIDC + PKCE), enable TOTP/WebAuthn MFA, and turn on Threat Protection (Adaptive Auth) for high-value pools.
