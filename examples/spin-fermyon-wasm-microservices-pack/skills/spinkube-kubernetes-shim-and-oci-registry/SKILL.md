---
name: spinkube-kubernetes-shim-and-oci-registry
description: Deploy Fermyon Spin apps onto Kubernetes via SpinKube SpinApp CRDs and OCI artifact digests.
---
# SpinKube SpinApp Scheduling & Immutable OCI Artifacts

## Operational Guidance
- Push Spin applications via spin registry push to private OCI registries and reference immutable @sha256 digests inside SpinKube SpinApp manifests running on containerd-shim-spin worker nodes.
- Pair SpinApp workloads with KEDA HTTP/Prometheus scalers and explicit memory/CPU limits so high-density Wasm microservices scale from zero to hundreds of requests cleanly.
