---
name: globalnet-overlapping-cidr-planning
description: Enable Submariner Globalnet when joining legacy clusters with overlapping Pod/Service CIDRs.
---
# Globalnet Overlapping-CIDR Translation & Bandwidth Monitoring

## Operational Guidance
- Enable Submariner Globalnet at Broker initialization whenever joining brownfield Kubernetes clusters whose Pod or Service CIDRs overlap, assigning each cluster a unique non-overlapping GlobalCIDR allocation.
- Monitor submariner_connection_status and submariner_connection_latency_seconds Prometheus metrics on Gateway nodes to catch cross-region tunnel degradation or MTU fragmentation before application timeouts occur.
