---
name: dual-mode-registration-and-socket-proxy
description: Join private edge/VPC child clusters to Clusternet Parent in Pull or Dual mode with TLS socket proxying.
---
# Private Child-Cluster Registration & TLS Socket Proxy Hygiene

## Operational Guidance
- Register firewall-restricted or private-VPC child clusters using Clusternet Pull or Dual mode so clusternet-agent dials outbound over TLS to clusternet-hub instead of exposing child kube-apiservers publicly.
- Enforce strict RBAC on Clusternet parent shadow namespaces and rotate child-cluster bootstrap tokens immediately after initial ManagedCluster CSR approval.
