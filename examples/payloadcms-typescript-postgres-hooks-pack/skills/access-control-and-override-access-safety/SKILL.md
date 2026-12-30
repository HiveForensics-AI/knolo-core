---
name: access-control-and-override-access-safety
description: Pass overrideAccess: false intentionally in Payload CMS Local API calls acting on behalf of authenticated users.
---
# Payload Access Control & Local API overrideAccess Discipline

## Operational Guidance
- Remember that Payload CMS (payloadcms) Local API defaults to overrideAccess: true (bypassing collection access functions); whenever calling payload.find/update/delete inside custom endpoints or Server Actions on behalf of a user, pass user: req.user and overrideAccess: false explicitly.
- Define explicit collection-level and field-level access functions (returning boolean or scoped Where query constraints) so API REST and GraphQL routes never expose draft or cross-tenant documents.
