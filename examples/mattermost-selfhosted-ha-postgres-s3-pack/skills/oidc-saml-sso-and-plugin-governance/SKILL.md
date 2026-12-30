---
name: oidc-saml-sso-and-plugin-governance
description: Enforce SAML/OIDC SSO with MFA, lock down Mattermost plugin uploads, and scope bot/webhook tokens.
---
# Enterprise SSO/MFA Enforcement & Plugin Supply-Chain Hygiene

## Operational Guidance
- Authenticate staff through centralized SAML/OIDC SSO with MFA, disable open email signup, and restrict Mattermost System Console access and plugin installation strictly to audited CI/GitOps releases.
- Scope Mattermost Bot Accounts and Incoming/Outgoing Webhooks to explicit channels and rotate personal access tokens regularly rather than sharing admin tokens with CI integrations.
