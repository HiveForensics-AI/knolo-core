---
name: node-and-workload-attestation-selectors
description: Harden SPIRE node attestors and Kubernetes workload selectors so pods cannot spoof another service SPIFFE ID.
---
# SPIRE Node Attestation & Strict Workload Selector Binding

## Operational Guidance
- Combine cloud or TPM node attestation (`aws_iid`, `gcp_iit`, `k8s_psat`) with narrow Kubernetes workload selectors (`k8s:ns`, `k8s:sa`, `k8s:container-image` digest) rather than matching on mutable pod labels.
- Restrict SPIRE Agent Workload API socket (`/run/spire/sockets/agent.sock`) via read-only hostPath or CSI driver (`spiffe-csi-driver`) so unprivileged workloads fetch only their own attested SVIDs without shared secrets.
