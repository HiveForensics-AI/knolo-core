---
name: short-lived-certificates-and-oidc-sso
description: Replace static SSH keys and kubeconfigs with OIDC-backed short-lived Teleport certificates and hardware MFA.
---
# Short-Lived Teleport Certificates, OIDC SSO & Per-Session MFA

## Operational Guidance
- Eliminate static authorized_keys and long-lived kubeconfig tokens by issuing 8-to-12-hour Teleport certificates tied to OIDC/SAML groups, with require_session_mfa: true enforced on production roles.
- Disable local Teleport password logins for human operators after verifying SSO break-glass procedures, and require WebAuthn hardware keys for administrative role edits.
