---
name: envoy-xds-tls-overload
description: Envoy Overload Manager memory shrink actions, xDS snapshot validation, and strict downstream/upstream TLS.
---

# Envoy xDS NACK Safety, Overload Manager & TLS Hardening

## Overload Manager & xDS Hygiene
- Configure the Envoy Overload Manager (shrink_heap, stop_accepting_requests, global_downstream_max_connections) below container cgroup memory limits so Envoy sheds load cleanly instead of OOM-killing active connections.
- Validate xDS snapshots in CI (envoy --mode validate) and monitor update_rejected (NACK) counters; a control plane pushing invalid EDS/CDS updates must preserve last-known-good state.
- Enforce TLS 1.2+/1.3 with SDS certificate rotation and use_remote_address: true plus exact xff_num_trusted_hops at ingress edges.
