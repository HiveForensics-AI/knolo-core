---
name: oidc-saml-sso-and-safe-release-upgrades
description: Enforce OIDC/SAML SSO with SCIM provisioning and follow Zulip's sequential major-release upgrade path.
---
# SSO/SCIM Identity Hygiene & Sequential Zulip Upgrades

## Operational Guidance
- Configure SAML or OIDC authentication with automated SCIM deprovisioning so departed engineers immediately lose access to private streams and API bot tokens.
- Always upgrade Zulip sequentially across major versions using scripts/upgrade-zulip-from-git or official release tarballs, backing up PostgreSQL before schema migrations.
