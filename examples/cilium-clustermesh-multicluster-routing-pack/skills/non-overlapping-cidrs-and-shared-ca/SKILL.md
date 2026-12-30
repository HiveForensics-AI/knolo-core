---
name: non-overlapping-cidrs-and-shared-ca
description: Plan unique cluster IDs, non-overlapping Pod CIDRs, and a shared root CA before enabling Cilium ClusterMesh.
---
# ClusterMesh CIDR Planning, Unique IDs & Shared Root CA

## Operational Guidance
- Assign every participating cluster a unique cluster.id (1-255), unique cluster.name, and strictly non-overlapping Pod CIDR ranges with full L3 node-to-node reachability before running cilium clustermesh enable.
- Sign Cilium ClusterMesh API server and Hubble certificates from a shared enterprise root CA (managed via cert-manager) so cross-cluster WireGuard encryption and mTLS trust verify seamlessly.
