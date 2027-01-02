---
name: kibana-spaces-rbac-and-saved-objects
description: Prevent accidental dashboard edits and cross-team data exposure in Kibana using RBAC Spaces, narrow Data Views, and API-driven Saved Object promotions.
---
# Kibana Spaces, RBAC & Dashboard GitOps

## Governance Standards
- Partition teams and environments into dedicated `kibana` **Spaces** paired with least-privilege Elasticsearch roles granting index read access strictly to each team's index patterns (never grant `superuser` or `*` read access to general viewers).
- Point Data Views at explicit data-stream aliases (`logs-payments-*`, never `*`) so wildcard Discover searches cannot fan out across hundreds of unrelated cold indices.
- Export production dashboards, alerts, and Data Views via `/api/saved_objects/_export` into Git and promote across staging -> prod via CI rather than manual live edits.
