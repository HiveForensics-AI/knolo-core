---
name: oidc-sso-and-registration-controls
description: Integrate Vikunja with OIDC providers and disable open local registration for private team workspaces.
---
# OIDC Single Sign-On & Local Registration Lockdown

## Operational Guidance
- Configure auth.openid.providers in config.yml with your corporate OIDC IdP (Keycloak/Authentik/Zitadel) and set VIKUNJA_SERVICE_ENABLEREGISTRATION=false so unauthorized accounts cannot self-register.
- Scope personal API tokens to minimal project read/write permissions with explicit expiration dates when automating task creation from CI or webhooks.
