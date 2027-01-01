---
name: hubble-flow-metrics-and-wireguard-mesh
description: Gain zero-instrumentation L3/L4/DNS visibility and encrypt pod-to-pod node traffic.
---
# Hubble Prometheus Flows & Transparent Node WireGuard

## Operational Guidance
- Enable Hubble Relay + Prometheus metrics (dns, drop, tcp, http) with bounded label cardinality so Prometheus TSDB stays lean.
- Turn on encryption.type=wireguard with nodeEncryption=true for transparent kernel-level encryption across Kubernetes worker nodes.
