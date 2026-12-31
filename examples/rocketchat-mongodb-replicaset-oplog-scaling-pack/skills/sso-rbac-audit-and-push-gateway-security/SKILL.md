---
name: sso-rbac-audit-and-push-gateway-security
description: Enforce OAuth/SAML SSO, restrict custom app/webhook permissions, and lock down Rocket.Chat API rate limits.
---
# SSO Enforcement, Rate-Limiter Tuning & Webhook Hygiene

## Operational Guidance
- Enable OIDC/SAML SSO with role mapping and disable open registration (RegistrationForm=Disabled) on internal corporate workspaces.
- Keep DDP and REST API rate limiters active, review installed Marketplace apps regularly, and restrict outgoing webhook integrations to allowlisted internal hosts.
