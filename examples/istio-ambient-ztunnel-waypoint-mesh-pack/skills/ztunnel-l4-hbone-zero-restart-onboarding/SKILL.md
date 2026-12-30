---
name: ztunnel-l4-hbone-zero-restart-onboarding
description: Enroll namespaces into Istio Ambient L4 mTLS via istio.io/dataplane-mode=ambient with zero pod restarts.
---
# Sidecarless ztunnel L4 HBONE Onboarding & Identity Hygiene

## Operational Guidance
- Label namespaces with istio.io/dataplane-mode=ambient so the per-node Rust ztunnel DaemonSet transparently upgrades pod-to-pod traffic to SPIFFE mTLS over HTTP/2 HBONE tunnels without injecting sidecars or restarting workloads.
- Confirm every workload uses a dedicated Kubernetes ServiceAccount (never default) before enforcing L4 PeerAuthentication STRICT and ztunnel AuthorizationPolicy rules.
