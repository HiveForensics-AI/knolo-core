---
name: dex-oidc-connectors-and-ha-storage
description: Operate Dex OIDC identity broker in HA with PostgreSQL/Kubernetes CRD storage, scoped LDAP/GitHub connectors, and narrow group allowlists.
---
# Dex Broker HA & Connector Governance

## Broker Operations
- Back multi-replica **Dex** deployments with PostgreSQL or Kubernetes CRD storage (never `sqlite3` or `memory` across >1 replica, which breaks OAuth state/refresh tokens across pods).
- Scope Dex connectors tightly (e.g. GitHub `orgs:` + `loadAllGroups: false`, LDAP `userSearch`/`groupSearch` filters) so only authorized org members can mint OIDC tokens.
- Rotate `staticClients` secrets via Secrets Manager and monitor Dex `/healthz` + token issuance metrics.
