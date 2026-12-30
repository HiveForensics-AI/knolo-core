---
name: organization-isolation-and-mfa
description: Isolate B2B customer tenants into distinct Casdoor organizations with mandatory TOTP/WebAuthn MFA.
---
# Multi-Tenant Organization Boundaries & Mandatory MFA

## Operational Guidance
- Map distinct B2B tenants to separate Casdoor Organizations with scoped SAML/OIDC enterprise IdP connectors so one tenant's misconfigured SSO provider cannot authenticate users into another organization.
- Enforce TOTP or WebAuthn/Passkey MFA on built-in admin and privileged operator accounts, and remove or rename the default built-in admin credentials immediately after bootstrap.
