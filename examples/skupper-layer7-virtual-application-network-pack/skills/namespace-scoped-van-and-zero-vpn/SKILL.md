---
name: namespace-scoped-van-and-zero-vpn
description: Connect hybrid cloud and on-prem Kubernetes namespaces via Skupper L7 mTLS routers without cluster-admin VPNs.
---
# Namespace-Scoped Virtual Application Networks & Least-Privilege Links

## Operational Guidance
- Deploy Skupper inside individual application namespaces (requiring no cluster-admin privileges or VPC peering) so an on-prem private database or legacy service connects outbound via mTLS to a cloud cluster without opening inbound corporate firewall ports.
- Expose only explicit target services via Skupper Service/Listener/Connector definitions (TCP, HTTP, HTTP2, gRPC) so remote sites never gain raw L3 pod-CIDR network access.
