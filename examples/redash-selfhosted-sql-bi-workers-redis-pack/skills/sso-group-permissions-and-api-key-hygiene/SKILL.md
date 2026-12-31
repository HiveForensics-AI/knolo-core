---
name: sso-group-permissions-and-api-key-hygiene
description: Enable Google/SAML/OIDC SSO, scope Data Source access by Groups, and disable public query/dashboard leaks.
---
# SSO Group Scoping & Public Link Governance

## Operational Guidance
- Organize analysts into Redash Groups with View-Only vs Full-Access Data Source grants and disable REDASH_ALLOW_SCRIPTS_IN_USER_INPUT / unrestricted public dashboard sharing when handling confidential metrics.
- Rotate user and query API keys periodically and monitor /status.json for RQ queue depth and outdated scheduled jobs.
