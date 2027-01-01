---
name: scram-auth-query-and-zero-downtime-reload
description: Eliminate static plaintext userlist.txt files and drain pools cleanly during restarts.
---
# SCRAM-SHA-256 auth_query & Zero-Downtime Binary Upgrades

## Operational Guidance
- Use auth_type = scram-sha-256 with a least-privilege auth_user executing a SECURITY DEFINER lookup function via auth_query so password rotations take effect immediately.
- Issue PAUSE; before PostgreSQL primary switchovers and RESUME; once DNS/VIP points to the promoted node to avoid client-visible connection errors.
