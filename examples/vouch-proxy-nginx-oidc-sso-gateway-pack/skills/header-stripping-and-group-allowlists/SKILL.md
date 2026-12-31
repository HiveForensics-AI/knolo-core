---
name: header-stripping-and-group-allowlists
description: Strip client-supplied X-Vouch-* headers at NGINX ingress and enforce OIDC group/domain allowlists.
---
# Anti-Spoofing Header Hygiene & OIDC Group Allowlists

## Operational Guidance
- Always overwrite or clear X-Vouch-User and X-Vouch-IdP-Claims-* headers from the incoming client request in NGINX before injecting auth_request_set variables to prevent header spoofing.
- Enforce explicit allowAllUsers: false with domains, whiteList, or OIDC group filters in config.yml so personal or external IdP accounts cannot access internal dashboards.
