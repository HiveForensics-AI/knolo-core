---
name: scopes-host-catalogs-and-least-privilege-grants
description: Structure Boundary org/project scopes with dynamic cloud host catalogs and narrow target grants.
---
# Boundary Scope Hierarchy, Dynamic Host Catalogs & Grants

## Operational Guidance
- Model organizations and projects to mirror team ownership, attaching AWS/Azure dynamic host catalogs filtered by tags so ephemeral compute instances register and deregister automatically.
- Restrict target grants to authorize-session actions on explicit target IDs and enforce session_max_seconds plus session_connection_limit per target.
