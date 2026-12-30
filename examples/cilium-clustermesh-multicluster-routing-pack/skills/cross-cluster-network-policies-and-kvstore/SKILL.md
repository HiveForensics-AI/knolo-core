---
name: cross-cluster-network-policies-and-kvstore
description: Author cluster-scoped CiliumNetworkPolicies using io.cilium.k8s.policy.cluster and monitor clustermesh-apiserver.
---
# Cross-Cluster Identity Policies & Apiserver Sync Health

## Operational Guidance
- Scope CiliumNetworkPolicy ingress/egress selectors with io.cilium.k8s.policy.cluster labels so frontend pods in cluster-a can reach only approved API pods in cluster-b rather than opening flat cross-cluster trust.
- Monitor cilium_clustermesh_remote_clusters and clustermesh-apiserver etcd sync lag continuously, because a partitioned apiserver keeps existing datapath routes intact but freezes new remote endpoint updates.
