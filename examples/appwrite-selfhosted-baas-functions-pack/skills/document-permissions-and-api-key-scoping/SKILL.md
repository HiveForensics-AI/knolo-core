---
name: document-permissions-and-api-key-scoping
description: Enforce explicit Appwrite collection/document Role permissions and narrow server API key scopes.
---
# Appwrite Document-Level Permissions & Scoped API Keys

## Operational Guidance
- Enable document-level security on user-owned Appwrite collections and grant narrow Role.user(id) or Role.team(teamId) permissions instead of Role.any() or Role.users() on writable data.
- Never embed Appwrite server API keys in browser or mobile bundles; issue separate server API keys per integration with minimal scopes and explicit expiration dates.
