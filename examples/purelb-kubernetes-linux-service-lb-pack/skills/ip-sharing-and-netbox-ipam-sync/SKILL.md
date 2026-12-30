---
name: ip-sharing-and-netbox-ipam-sync
description: Use PureLB sharing keys safely and integrate external NetBox IPAM for enterprise address governance.
---
# Controlled VIP Sharing & External NetBox IPAM Governance

## Operational Guidance
- Use purelb.io/allow-shared-ip annotations strictly for services owning distinct non-overlapping ports (for example UDP 53 and TCP 53 for DNS) so VIP exhaustion is avoided without port conflicts.
- For large multi-cluster bare-metal fleets, back PureLB ServiceGroups with NetBox IPAM integration so allocated Kubernetes LoadBalancer IPs stay reconciled with corporate network inventory.
