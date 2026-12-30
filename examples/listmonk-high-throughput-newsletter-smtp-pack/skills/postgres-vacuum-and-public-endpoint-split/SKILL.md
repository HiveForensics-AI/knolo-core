---
name: postgres-vacuum-and-public-endpoint-split
description: Split listmonk public subscription/tracking routes from the admin UI and tune PostgreSQL for large lists.
---
# Public vs Admin Route Separation & PostgreSQL List Scaling

## Operational Guidance
- Expose only public listmonk paths (/subscription, /link, /campaign/.../pixel, /api/public) through public ingress while keeping the admin dashboard and /api/campaigns locked behind VPN/SSO and scoped API users.
- Keep PostgreSQL autovacuum healthy on subscribers and campaign_views tables and enable periodic cleanup of aged campaign click/view logs if compliance or disk limits require bounded retention.
