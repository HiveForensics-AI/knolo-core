---
name: metabase-signed-embedding-and-locked-params
description: Prevent cross-tenant data leaks in Metabase embeds by signing JWTs strictly on the backend, marking tenant params Locked, and setting <=10m expiry.
---
# Metabase Signed Embedding Security

## Multi-Tenant Controls
- Always mark tenant-scoping parameters (`tenant_id`, `org_id`) as **Locked** in `metabase` embedding settings and sign the embed JWT strictly on your backend using `MB_EMBEDDING_SECRET_KEY`—never sign tokens in client JS or leave tenant filters as Editable.
- Keep signed embed token lifetimes short (`exp <= 10 minutes`) so leaked iframe URLs expire rapidly.
- Test every embedded dashboard with a non-privileged tenant token attempting to tamper with URL query parameters to confirm Metabase rejects unauthorized filters.
