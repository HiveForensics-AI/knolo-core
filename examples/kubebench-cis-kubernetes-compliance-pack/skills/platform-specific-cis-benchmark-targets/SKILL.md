---
name: platform-specific-cis-benchmark-targets
description: Run kube-bench with exact managed-cluster benchmark profiles (eks-1.5, gke-1.6, aks-1.0, rke2) to avoid false FAILs.
---
# Platform-Matched CIS Profiles & Accurate Target Scoping

## Operational Guidance
- Pass explicit --benchmark flags matching your exact Kubernetes distribution (for example eks-1.5, gke-1.6, rke2-cis-1.8) when running kube-bench (kubebench) so managed control-plane checks are not misreported as worker failures.
- Run separate kube-bench Jobs targeting control-plane nodes (--targets master,etcd,controlplane) and worker nodes (--targets node,policies) using explicit nodeSelector and tolerations.
