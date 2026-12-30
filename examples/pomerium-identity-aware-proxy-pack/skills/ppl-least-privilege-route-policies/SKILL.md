---
name: ppl-least-privilege-route-policies
description: Author explicit Pomerium Policy Language allow/deny blocks scoped by IdP groups, device posture, and paths.
---
# Pomerium Policy Language (PPL) Least-Privilege Route Rules

## Operational Guidance
- Replace broad allow_any_authenticated_user directives with explicit PPL allow blocks matching IdP group IDs, verified email domains, and exact HTTP path prefixes for sensitive internal admin apps.
- Separate public webhook paths into dedicated routes with narrow path matching and explicit allow_public_unauthenticated_access rather than relaxing authentication on an entire upstream domain.
